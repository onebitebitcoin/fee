from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import UTC, datetime

from sqlalchemy.orm import Session

import logging

from backend.app.db.models import CrawlError, CrawlRun, DepositStatusSnapshot, ExchangeCapabilitySnapshot, ExchangeNotice, KoreaWithdrawalLimitSnapshot, LightningSwapFeeSnapshot, NetworkStatusSnapshot, TickerSnapshot, WithdrawalFeeSnapshot
from backend.app.domain.market_core import ALL_EXCHANGES, fetch_usd_krw_rate, get_ticker, get_withdrawal_fees
from backend.app.domain.market_paths import get_network_status
from backend.app.services.lightning_scraper import get_all_lightning_swap_fees
from backend.app.services.service_overrides import apply_overrides, load_overrides
from backend.app.services.notice_scraper import get_all_notices, fetch_notices_for_exchange
from backend.app.services.volume_service import fetch_exchange_volumes
from backend.app.services.withdrawal_alert import notify_withdrawal_changes
from backend.app.db import repositories

# 지연 임포트: 순환 참조 방지용 (실제 호출은 run_full_crawl 내에서)
def _invalidate_market_cache() -> None:
    try:
        from backend.app.api.routes.market import invalidate_status_cache  # noqa: PLC0415
        invalidate_status_cache()
    except Exception:
        pass

logger = logging.getLogger(__name__)


class CrawlService:
    def __init__(self, db: Session):
        self.db = db

    def run_full_crawl(self, trigger: str = 'manual') -> CrawlRun:
        crawl_run = CrawlRun(trigger=trigger, status='running')
        self.db.add(crawl_run)
        self.db.commit()
        self.db.refresh(crawl_run)

        try:
            usd_krw_rate = fetch_usd_krw_rate()
            crawl_run.usd_krw_rate = usd_krw_rate

            # Phase 1: 독립 스테이지를 동시 fetch (DB 저장 없음)
            with ThreadPoolExecutor(max_workers=4) as pool:
                f_exchange  = pool.submit(self._fetch_exchange_data, usd_krw_rate)
                f_network   = pool.submit(get_network_status, 'all')
                f_lightning = pool.submit(get_all_lightning_swap_fees)
                f_notices   = pool.submit(get_all_notices)
            # with 블록 종료 시 모든 Future 완료 보장
            exchange_raw  = f_exchange.result()
            network_raw   = f_network.result()
            lightning_raw = f_lightning.result()
            notice_raw    = f_notices.result()

            # Phase 2: 순차 DB 저장 (SQLAlchemy Session 단일 스레드 보장)
            # 네트워크 상태 변경 감지를 위해 이전 크롤 상태를 먼저 조회
            prev_network_rows = repositories.get_prev_run_network_status(self.db, crawl_run.id)

            ticker_count, withdrawal_count, error_count, _ln_btc_exchanges = \
                self._save_exchange_data(crawl_run, exchange_raw)
            network_count   = self._save_network_status(crawl_run, network_raw)
            lightning_count = self._save_lightning_fees(crawl_run, lightning_raw)
            capability_count = self._crawl_capabilities(crawl_run, _ln_btc_exchanges)
            self._save_notices(crawl_run, notice_raw)

            # 네트워크 상태 변경 감지 → 관련 공지 추가 탐색
            new_network_rows = repositories.list_network_status_for_run(self.db, crawl_run.id)
            self._fetch_and_save_targeted_notices(crawl_run, prev_network_rows, new_network_rows)

            deposit_count = self._crawl_korea_deposit_status(crawl_run)
            volume_count = self._crawl_exchange_volumes(crawl_run)
            limit_count  = self._crawl_korea_withdrawal_limits(crawl_run)

            crawl_run.status = 'partial_success' if error_count else 'success'
            crawl_run.message = (
                f'tickers={ticker_count}, withdrawals={withdrawal_count}, '
                f'networks={network_count}, lightning_swaps={lightning_count}, '
                f'capabilities={capability_count}, deposits={deposit_count}, '
                f'volumes={volume_count}, limits={limit_count}, errors={error_count}'
            )
            _invalidate_market_cache()
        except Exception as exc:
            self.db.rollback()
            self._add_error(crawl_run.id, None, None, 'crawl', str(exc))
            crawl_run.status = 'failed'
            crawl_run.message = str(exc)
        finally:
            crawl_run.completed_at = datetime.now(UTC)
            self.db.add(crawl_run)
            self.db.commit()
            self.db.refresh(crawl_run)
        if crawl_run.status != 'failed':
            try:
                notify_withdrawal_changes(self.db, crawl_run.id)
            except Exception as exc:
                logger.warning('출금 상태 알림 처리 실패: %s', exc)
        return crawl_run

    def _fetch_exchange_data(self, usd_krw_rate: float) -> dict[str, dict]:
        """전 거래소의 ticker + BTC/USDT withdrawal을 병렬 fetch하고 결과 dict를 반환한다. DB 접근 없음."""
        def _fetch_one(exchange: str) -> dict:
            return {
                'exchange': exchange,
                'ticker': get_ticker(exchange),
                'btc_wd': get_withdrawal_fees(exchange, 'BTC'),
                'usdt_wd': get_withdrawal_fees(exchange, 'USDT'),
            }

        fetch_results: dict[str, dict] = {}
        with ThreadPoolExecutor(max_workers=10) as executor:
            future_to_exchange = {executor.submit(_fetch_one, ex): ex for ex in ALL_EXCHANGES}
            for future in as_completed(future_to_exchange):
                ex = future_to_exchange[future]
                try:
                    fetch_results[ex] = future.result()
                except Exception as exc:
                    logger.error('Exchange fetch failed for %s: %s', ex, exc)
                    fetch_results[ex] = {
                        'exchange': ex,
                        'ticker': {'error': str(exc)},
                        'btc_wd': {'error': str(exc)},
                        'usdt_wd': {'error': str(exc)},
                    }
        return fetch_results

    def _save_exchange_data(
        self, crawl_run: CrawlRun, fetch_results: dict[str, dict],
    ) -> tuple[int, int, int, set[str]]:
        """fetch_results를 DB에 순차 저장하고 (ticker_count, withdrawal_count, error_count, ln_btc_exchanges)를 반환한다."""
        ticker_count = 0
        withdrawal_count = 0
        error_count = 0
        ln_btc_exchanges: set[str] = set()

        for exchange in ALL_EXCHANGES:
            result = fetch_results[exchange]
            ticker_payload = result['ticker']

            if 'error' in ticker_payload:
                self._add_error(crawl_run.id, exchange, None, 'ticker', ticker_payload['error'])
                error_count += 1
            else:
                markets = ticker_payload.get('markets', [ticker_payload])
                for market in markets:
                    self.db.add(TickerSnapshot(
                        crawl_run_id=crawl_run.id,
                        exchange=market['exchange'],
                        pair=market['pair'],
                        market_type=market['market_type'],
                        currency=market['currency'],
                        price=market['price'],
                        high_24h=market.get('high_24h'),
                        low_24h=market.get('low_24h'),
                        volume_24h_btc=market.get('volume_24h_btc'),
                        maker_fee_pct=market.get('maker_fee_pct'),
                        taker_fee_pct=market.get('taker_fee_pct'),
                        maker_fee_usd=market.get('maker_fee_usd'),
                        maker_fee_krw=market.get('maker_fee_krw'),
                        taker_fee_usd=market.get('taker_fee_usd'),
                        taker_fee_krw=market.get('taker_fee_krw'),
                        usd_krw_rate=market.get('usd_krw_rate'),
                    ))
                    ticker_count += 1

            for coin, wd_key in [('BTC', 'btc_wd'), ('USDT', 'usdt_wd')]:
                withdrawal_payload = result[wd_key]
                if 'error' in withdrawal_payload:
                    self._add_error(crawl_run.id, exchange, coin, 'withdrawal', withdrawal_payload['error'])
                    error_count += 1
                    continue
                for network in withdrawal_payload['networks']:
                    label = network.get('label', 'unknown')
                    fee = network.get('fee')
                    enabled = network.get('enabled', True)
                    self.db.add(WithdrawalFeeSnapshot(
                        crawl_run_id=crawl_run.id,
                        exchange=exchange,
                        coin=coin,
                        source=withdrawal_payload['source'],
                        network_label=label,
                        fee=fee,
                        fee_usd=network.get('fee_usd'),
                        fee_krw=network.get('fee_krw'),
                        min_withdrawal=network.get('min'),
                        max_withdrawal=network.get('max'),
                        fee_pct=network.get('fee_pct'),
                        enabled=enabled,
                        note=network.get('note'),
                        suspension_reason=network.get('suspension_reason'),
                        suspension_message=network.get('suspension_message'),
                    ))
                    withdrawal_count += 1
                    if coin == 'BTC' and enabled and fee is not None and 'lightning' in label.lower():
                        ln_btc_exchanges.add(exchange)

        return ticker_count, withdrawal_count, error_count, ln_btc_exchanges

    def _save_network_status(self, crawl_run: CrawlRun, network_payload: dict) -> int:
        """network_payload를 DB에 저장하고 건수를 반환한다."""
        network_count = 0
        exchanges = network_payload.get('exchanges', {}) if isinstance(network_payload, dict) else {}
        for exchange, data in exchanges.items():
            suspended = data.get('suspended_networks', [])
            if not suspended:
                self.db.add(NetworkStatusSnapshot(crawl_run_id=crawl_run.id, exchange=exchange, status='ok'))
                network_count += 1
                continue
            for item in suspended:
                self.db.add(NetworkStatusSnapshot(
                    crawl_run_id=crawl_run.id,
                    exchange=exchange,
                    coin=item.get('coin'),
                    network=item.get('network'),
                    status=item.get('status', 'maintenance_detected'),
                    reason=item.get('reason'),
                    source_url=item.get('source_url'),
                    detected_at=item.get('detected_at'),
                ))
                network_count += 1
        return network_count

    def _save_lightning_fees(self, crawl_run: CrawlRun, lightning_fees: list[dict]) -> int:
        """lightning_fees를 DB에 저장하고 건수를 반환한다. 오류가 나도 전체 크롤링 성공에 영향 없음."""
        lightning_count = 0
        lightning_fees = apply_overrides(lightning_fees, load_overrides(self.db))
        for fee_data in lightning_fees:
            if fee_data.get('error') and not fee_data.get('disabled_by_override'):
                logger.warning('Lightning swap fee partial: %s - %s', fee_data.get('service_name'), fee_data['error'])
                self._add_error(crawl_run.id, None, None, 'lightning_swap', f"{fee_data.get('service_name', 'unknown')}: {fee_data['error']}")
                # lightning_swap 오류는 error_count에 포함하지 않음 (부가 정보)
            self.db.add(LightningSwapFeeSnapshot(
                crawl_run_id=crawl_run.id,
                service_name=fee_data.get('service_name', 'unknown'),
                fee_pct=fee_data.get('fee_pct'),
                fee_fixed_sat=fee_data.get('fee_fixed_sat'),
                min_amount_sat=fee_data.get('min_amount_sat'),
                max_amount_sat=fee_data.get('max_amount_sat'),
                enabled=fee_data.get('enabled', True),
                source_url=fee_data.get('source_url'),
                error_message=fee_data.get('error'),
                direction=fee_data.get('direction'),
            ))
            lightning_count += 1
        return lightning_count

    def _crawl_capabilities(self, crawl_run: CrawlRun, ln_btc_exchanges: set[str]) -> int:
        """거래소별 Lightning 입출금 지원 여부를 저장하고 저장 건수를 반환한다."""
        capability_count = 0
        for ex in ALL_EXCHANGES:
            has_ln = ex in ln_btc_exchanges
            self.db.add(ExchangeCapabilitySnapshot(
                crawl_run_id=crawl_run.id,
                exchange=ex,
                supports_lightning_deposit=has_ln,
                supports_lightning_withdrawal=has_ln,
            ))
            capability_count += 1
        return capability_count

    @staticmethod
    def _detect_network_changes(
        prev_rows: list,
        new_rows: list,
    ) -> list[dict]:
        """이전/현재 NetworkStatusSnapshot 목록을 비교하여 상태가 변경된 항목 반환.

        반환: list of {exchange, coin, network, change_type: 'suspended'|'resumed'}
        """
        def _suspended_set(rows: list) -> set[tuple]:
            return {
                (r.exchange, r.coin or '', r.network or '')
                for r in rows
                if r.status != 'ok'
            }

        prev_suspended = _suspended_set(prev_rows)
        new_suspended = _suspended_set(new_rows)

        changes: list[dict] = []
        for key in new_suspended - prev_suspended:
            changes.append({'exchange': key[0], 'coin': key[1] or None, 'network': key[2] or None, 'change_type': 'suspended'})
        for key in prev_suspended - new_suspended:
            changes.append({'exchange': key[0], 'coin': key[1] or None, 'network': key[2] or None, 'change_type': 'resumed'})
        return changes

    def _save_notices(self, crawl_run: CrawlRun, notices_data: list) -> None:
        """notices_data를 DB에 저장한다. 오류가 나도 전체 크롤링 성공에 영향 없음.

        (exchange, title, published_at) 조합이 이미 존재하면 삽입하지 않는다.
        """
        try:
            for notice in notices_data:
                exchange = notice.get('exchange', 'unknown')
                title = notice.get('title', '')
                published_at = notice.get('published_at')
                exists = self.db.query(ExchangeNotice).filter(
                    ExchangeNotice.exchange == exchange,
                    ExchangeNotice.title == title,
                    ExchangeNotice.published_at == published_at,
                ).first()
                if exists:
                    continue
                self.db.add(ExchangeNotice(
                    crawl_run_id=crawl_run.id,
                    exchange=exchange,
                    title=title,
                    url=notice.get('url'),
                    published_at=published_at,
                ))
        except Exception as exc:
            logger.warning('Notice saving failed: %s', exc)

    def _fetch_and_save_targeted_notices(
        self,
        crawl_run: CrawlRun,
        prev_rows: list,
        new_rows: list,
    ) -> None:
        """네트워크 상태 변경이 감지된 거래소에 대해 관련 공지를 추가 탐색·저장.

        변경이 없으면 아무것도 하지 않는다.
        """
        changes = self._detect_network_changes(prev_rows, new_rows)
        if not changes:
            return

        # exchange별로 변경된 coin/network 키워드 묶기
        exchange_keywords: dict[str, set[str]] = {}
        for change in changes:
            ex = change['exchange']
            if ex not in exchange_keywords:
                exchange_keywords[ex] = set()
            if change.get('coin'):
                exchange_keywords[ex].add(change['coin'])
            if change.get('network'):
                # 네트워크명에서 주요 단어만 추출 (예: "Aptos" from "Aptos Network")
                # 일반적 단어(Network, Chain, Token 등)는 노이즈가 되므로 제외
                _NETWORK_STOPWORDS = {'network', 'chain', 'token', 'protocol', 'mainnet', 'testnet', 'the', 'and'}
                for word in change['network'].split():
                    if len(word) >= 3 and word.lower() not in _NETWORK_STOPWORDS:
                        exchange_keywords[ex].add(word)

        logger.info(
            'Network status changes detected: %d change(s) across exchanges: %s',
            len(changes),
            list(exchange_keywords.keys()),
        )

        for exchange, keywords in exchange_keywords.items():
            targeted = fetch_notices_for_exchange(exchange, list(keywords))
            if targeted:
                logger.info('Targeted notices found for %s (%d): %s', exchange, len(targeted), [n['title'] for n in targeted])
                self._save_notices(crawl_run, targeted)

    def _crawl_exchange_volumes(self, crawl_run: CrawlRun) -> int:
        """CoinGecko에서 거래소 24H 거래량을 가져와 저장한다. 하루 1회만 실제 API 호출.

        오늘 이미 저장된 데이터가 있으면 건너뛰고 0을 반환한다.
        """
        try:
            # 오늘 이미 거래량 데이터가 있으면 재호출 방지
            existing = repositories.get_latest_exchange_volumes(self.db)
            if existing:
                from datetime import date, timezone
                latest_ts = max(r.recorded_at for r in existing)
                if latest_ts.astimezone(timezone.utc).date() == date.today():
                    logger.info('Exchange volumes already fetched today, skipping CoinGecko call.')
                    return 0

            # BTC 가격 추출 (USD 환산용)
            btc_price_usd: float | None = None
            if crawl_run.usd_krw_rate:
                try:
                    tickers = repositories.list_ticker_snapshots_for_run(self.db, crawl_run.id)
                    for t in tickers:
                        if t.currency == 'KRW' and t.pair and 'BTC' in t.pair and t.price:
                            btc_price_usd = float(t.price) / float(crawl_run.usd_krw_rate)
                            break
                except Exception:
                    pass

            records = fetch_exchange_volumes(btc_price_usd)
            if records:
                repositories.save_exchange_volume_snapshots(self.db, crawl_run.id, records)
            return len(records)
        except Exception as exc:
            logger.warning('Exchange volume crawl failed: %s', exc)
            return 0

    def _crawl_korea_deposit_status(self, crawl_run: CrawlRun) -> int:
        """국내 거래소가 지금 그 체인으로 입금을 받는지 수집해 저장한다.

        공개 API 로 확인할 수 있는 곳만 담는다. 업비트·코인원·고팍스는 입금 상태를 공개하지
        않으므로 행이 남지 않고, 경로 계산은 그 경우 정적 정책만 보고 판단한다. 한 거래소가
        실패해도 나머지는 저장한다 — 이 데이터가 없으면 기존 동작으로 돌아갈 뿐이다.
        """
        from fee_checker import fetch_bithumb_deposit_status, fetch_korbit_deposit_status  # noqa: PLC0415

        fetchers = {
            'bithumb': fetch_bithumb_deposit_status,
            'korbit': fetch_korbit_deposit_status,
        }
        count = 0
        for exchange, fetcher in fetchers.items():
            for coin in ('BTC', 'USDT'):
                try:
                    rows = fetcher(coin)
                except Exception as exc:
                    logger.warning('%s %s deposit status fetch failed: %s', exchange, coin, exc)
                    self._add_error(crawl_run.id, exchange, coin, 'deposit_status', str(exc))
                    continue
                for row in rows:
                    self.db.add(DepositStatusSnapshot(
                        crawl_run_id=crawl_run.id,
                        exchange=row['exchange'],
                        coin=row['coin'],
                        network_label=row['network_label'],
                        enabled=row['enabled'],
                        reason=row.get('reason'),
                        message=row.get('message'),
                    ))
                    count += 1
        return count

    def _crawl_korea_withdrawal_limits(self, crawl_run: CrawlRun) -> int:
        """국내 거래소 출금 한도를 Playwright로 스크래핑하여 저장한다."""
        try:
            from fee_checker import scrape_korea_withdrawal_limits  # noqa: PLC0415
            scraped = scrape_korea_withdrawal_limits()
        except Exception as exc:
            logger.warning('Korea withdrawal limits scrape failed: %s', exc)
            scraped = {}

        # Playwright로 스크래핑 불가한 거래소의 공식 확인 정적 데이터
        # 빗썸: Playwright 차단 → en.bithumb.com 공식 영문 고객지원 기준 (1일 16 BTC)
        STATIC_ONLY: dict[str, dict] = {
            'bithumb': {'btc_per_tx_max': 16.0},
        }

        count = 0
        scraped_exchanges: set[str] = set()
        for exchange, limits in scraped.items():
            if not limits:
                continue
            snap = KoreaWithdrawalLimitSnapshot(
                crawl_run_id=crawl_run.id,
                exchange=exchange,
                krw_daily_verified_digital=limits.get('krw_daily_verified_digital'),
                btc_per_tx_max=limits.get('btc_per_tx_max'),
                source='playwright',
            )
            self.db.add(snap)
            scraped_exchanges.add(exchange)
            count += 1

        for exchange, limits in STATIC_ONLY.items():
            if exchange in scraped_exchanges:
                continue
            snap = KoreaWithdrawalLimitSnapshot(
                crawl_run_id=crawl_run.id,
                exchange=exchange,
                krw_daily_verified_digital=limits.get('krw_daily_verified_digital'),
                btc_per_tx_max=limits.get('btc_per_tx_max'),
                source='static',
            )
            self.db.add(snap)
            count += 1

        if count:
            self.db.flush()
        return count

    def _add_error(self, crawl_run_id: int, exchange: str | None, coin: str | None, stage: str, error_message: str) -> None:
        self.db.add(CrawlError(crawl_run_id=crawl_run_id, exchange=exchange, coin=coin, stage=stage, error_message=error_message))
        self.db.flush()
