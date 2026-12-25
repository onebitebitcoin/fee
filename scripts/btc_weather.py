#!/usr/bin/env python3
"""비트코인 기상도 판정 — 서버 호스트의 사용자 타이머(lab-fee-btc-weather)가 매시간 실행한다.

입력(모두 최근 24시간):
1. 가격: 운영 API /api/v1/market/btc-24h 의 24시간 변화율과 마지막 1시간 변화율, /btc-status 의 50일 추세.
2. 뉴스: my-news DB(xfeed.db, 읽기 전용)에서 비트코인 관심 기사·트윗 중 부정 비율 = 부정 ÷ (부정 + 긍정).
3. 커뮤니티: Mac 의 my-cafe 가 4시간마다 푸시하는 cafe_activity.json 의 최근 24시간 글 수 ÷ 7일 하루 평균과
   LLM 으로 분류한 글 분위기(부정 비율). 8시간 넘게 갱신되지 않았으면 커뮤니티 항목은 빼고 판정한다.
판정에 쓰는 '부정 비율'은 뉴스와 커뮤니티 부정 비율의 평균이다(한쪽만 있으면 그쪽 값).
4. 시장 기대감(화면에만 보이고 판정에는 쓰지 않는다): CoinGecko '오늘 비트코인 기분' 투표의 상승 비율과
   바이낸스·바이빗·OKX 선물의 롱 계정 비율을 '오른다'로 보고 평균한다. 매시간 expect_history 에 7일치를 남기고,
   기록이 없으면 거래소 3곳의 지난 7일 1시간 비율로 채운다(CoinGecko 는 지난 값을 주지 않는다).
   대규모 청산은 바이낸스 BTCUSDT 선물의 1시간 미결제약정(OI)이 OI_DROP_PCT% 넘게 줄고 가격이 PRICE_MOVE_PCT% 넘게
   움직인 시각으로 본다(포지션이 한꺼번에 강제로 닫히면 OI 가 급감한다). 바이낸스는 지난 30일 OI 를 주므로 매시간
   기록 7일치 전체에 liq_long(가격 하락) / liq_short(가격 상승)를 다시 붙인다. 값은 줄어든 OI(백만 달러)다.
   OKX 공개 청산 기록(최근 반나절만 제공)으로 잰 지난 1시간 롱·숏 청산 금액은 화면 설명에만 쓴다.

판정은 날씨 6단계(맑음~폭풍)다. 24시간 가격이 MOOD_CAP_CHG% 이상 올랐으면 부정 비율이 높아도 흐림까지만 간다. 날씨가 시간마다 들쭉날쭉하지 않도록
같은 판정이 두 번 연속 나와야 한 단계씩 움직인다. 1시간 -5% 이하 또는 24시간 -10% 이하 급락은 바로 반영한다.
날짜(한국 시간)마다 그날 마지막 판정(종가처럼)을 daily 에, 그 시각의 판정 수치를 daily_detail 에 남겨 기상도 달력에 쓴다.
오늘 칸이 언제나 화면 위쪽의 현재 날씨와 같도록, 가장 궂었던 날씨 대신 마지막 판정을 쓴다(0.29.2).
`--backfill N` 은 지난 N일의 daily 를 일봉 종가·50일 평균과 그날 뉴스 부정 비율로 채운다(커뮤니티 항목 없음).
결과는 BTC_NOTE_DIR/btc_weather.json 에 원자적으로 쓴다. 컨테이너가 이 폴더를 읽기 전용으로 마운트한다.

서버 파이썬이 3.10이고 가상환경이 없으므로 표준 라이브러리만 쓴다.
"""
from __future__ import annotations

import argparse
import json
import logging
import os
import sqlite3
import sys
import tempfile
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

API_BASE = os.environ.get('BTC_API_BASE', 'https://fee.onebitebitcoin.com/api/v1/market')
OUT_DIR = Path(os.environ.get('BTC_NOTE_DIR', '/home/measly/lab/fee-btc-note'))
MYNEWS_DB = Path(os.environ.get('MYNEWS_DB', '/home/measly/lab/my-news/data/xfeed.db'))
CAFE_PATH = OUT_DIR / 'cafe_activity.json'
OUT_PATH = OUT_DIR / 'btc_weather.json'

WEATHERS = (('clear', '맑음'), ('partly', '구름 조금'), ('cloudy', '흐림'),
            ('rain', '비'), ('thunder', '뇌우'), ('storm', '폭풍'))
CLEAR, PARTLY, CLOUDY, RAIN, THUNDER, STORM = range(6)
MIN_RATED_ITEMS = 30          # 부정·긍정으로 분류된 글이 이보다 적으면 뉴스 항목을 쓰지 않는다
CAFE_MAX_AGE = timedelta(hours=8)
STORM_AFTER = timedelta(hours=24)  # 뇌우 조건이 이만큼 이어지면 폭풍
HISTORY_KEEP = 72
EXPECT_KEEP = 24 * 7          # 시장 기대감 차트에 남기는 매시간 기록(7일)
COINGECKO_URL = ('https://api.coingecko.com/api/v3/coins/bitcoin?localization=false&tickers=false'
                 '&market_data=false&community_data=false&developer_data=false')
BINANCE_URL = 'https://fapi.binance.com/futures/data/globalLongShortAccountRatio?symbol=BTCUSDT&period=1h&limit={n}'
BYBIT_URL = 'https://api.bybit.com/v5/market/account-ratio?category=linear&symbol=BTCUSDT&period=1h&limit={n}'
OKX_URL = 'https://www.okx.com/api/v5/rubik/stat/contracts/long-short-account-ratio?ccy=BTC&period=1H'
OKX_LIQ_URL = 'https://www.okx.com/api/v5/public/liquidation-orders?instType=SWAP&uly=BTC-USDT&state=filled&limit=100'
OKX_CONTRACT_BTC = 0.01       # BTC-USDT-SWAP 계약 1개 = 0.01 BTC
LIQ_MAX_PAGES = 60            # 한 시간치를 읽을 때 넘기는 쪽 수 상한(평소 한 시간은 4쪽 안팎)
BINANCE_OI_URL = 'https://fapi.binance.com/futures/data/openInterestHist?symbol=BTCUSDT&period=1h&limit={n}'
BINANCE_KLINE_URL = 'https://fapi.binance.com/fapi/v1/klines?symbol=BTCUSDT&interval=1h&limit={n}'
OI_DROP_PCT = 3.0             # 1시간에 OI 가 이만큼(%) 넘게 줄면 대규모 청산으로 본다(평소 ±1% 안팎)
PRICE_MOVE_PCT = 1.0          # 그 시간 가격이 이만큼(%) 넘게 움직여야 한다. 내리면 롱 청산, 오르면 숏 청산
HOUR_MS = 3_600_000
MOOD_CAP_CHG = 3.0            # 24시간에 이만큼(%) 이상 오르면 부정 비율만으로는 흐림보다 궂어지지 않는다
DAILY_KEEP = 400
KST = timezone(timedelta(hours=9))

log = logging.getLogger('btc_weather')


# ── 판정(순수 함수) ─────────────────────────────────────────────

def is_severe(chg_24h: float, neg_pct: float | None, volume_ratio: float | None) -> bool:
    """뇌우 조건: 24시간 -7% 넘게 하락, 또는 부정 비율 50% 이상이면서 커뮤니티 글이 평소 2배 이상(가격이 오르는 중이면 제외)."""
    if chg_24h <= -7:
        return True
    if chg_24h >= MOOD_CAP_CHG:
        return False
    return neg_pct is not None and volume_ratio is not None and neg_pct >= 50 and volume_ratio >= 2


def raw_level(chg_24h: float, trend_state: int, neg_pct: float | None, volume_ratio: float | None) -> int:
    """이번 시간의 입력만으로 고른 날씨(0 맑음 ~ 4 뇌우). 폭풍은 지속 시간을 봐야 해서 next_state 가 정한다."""
    if is_severe(chg_24h, neg_pct, volume_ratio):
        return THUNDER
    neg = 35.0 if neg_pct is None else neg_pct  # 뉴스 항목이 없으면 중간값으로 본다
    if chg_24h <= -3 or (neg >= 45 and chg_24h < MOOD_CAP_CHG):
        return RAIN
    if chg_24h >= 5 and neg < 40:
        return CLEAR
    if trend_state < 0:
        return CLOUDY
    if trend_state > 0 and neg < 30:
        return CLEAR
    return PARTLY if neg < 40 else CLOUDY


def next_state(prev: dict | None, raw: int, now: datetime, emergency: bool) -> dict:
    """이전 상태에서 한 시간 뒤 상태. 같은 판정이 두 번 연속 나와야 한 단계씩 움직인다."""
    severe_since = None
    if raw >= THUNDER:
        severe_since = (prev or {}).get('severe_since') or now.isoformat()
    target = STORM if severe_since and now - datetime.fromisoformat(severe_since) >= STORM_AFTER else raw
    if prev is None or emergency:
        level = max(target, prev['level']) if (prev and emergency) else target
    elif target == prev['level']:
        level = prev['level']
    elif target == prev.get('pending'):
        level = prev['level'] + (1 if target > prev['level'] else -1)
    else:
        level = prev['level']
    return {'level': level, 'pending': target, 'severe_since': severe_since}


def combined_negative(news_pct: float | None, community_pct: float | None) -> float | None:
    """판정에 쓰는 부정 비율: 뉴스와 커뮤니티 부정 비율을 같은 비중으로 평균한다. 둘 다 없으면 None."""
    vals = [v for v in (news_pct, community_pct) if v is not None]
    return sum(vals) / len(vals) if vals else None


def reason_text(chg_24h: float, trend_state: int, neg_pct: float | None, volume_ratio: float | None) -> str:
    parts = [f"24시간 {chg_24h:+.1f}%", {1: '상승 추세', -1: '하락 추세'}.get(trend_state, '추세 혼조')]
    if neg_pct is not None:
        parts.append(f"부정 비율 {neg_pct:.0f}%")
    if volume_ratio is not None and volume_ratio >= 1.3:
        parts.append(f"커뮤니티 글 평소 {volume_ratio:.1f}배")
    return ' · '.join(parts)


# ── 입력 모으기 ────────────────────────────────────────────────

def fetch_json(url: str) -> dict | list:
    # 기본 Python-urllib User-Agent 는 Cloudflare 가 403 으로 막는다
    req = urllib.request.Request(url, headers={'User-Agent': 'fee-btc-weather/1.0'})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode('utf-8'))


def price_inputs(api_base: str = API_BASE) -> tuple[float, float, int]:
    """(24시간 변화율, 마지막 1시간 변화율, 50일 추세)."""
    price = fetch_json(f'{api_base}/btc-24h')['price']
    pts = price['points']
    chg_1h = (pts[-1]['close'] / pts[-2]['close'] - 1) * 100 if len(pts) >= 2 else 0.0
    trend = fetch_json(f'{api_base}/btc-status')['facts']['trend']['state']
    return float(price['change_pct']), chg_1h, int(trend)


def news_counts(db: Path, now: datetime, hours: int = 24) -> dict[str, int]:
    """now 까지 hours 시간 동안 비트코인 관심 기사·트윗의 감성별 개수(negative·positive·neutral). DB 는 읽기 전용으로 연다."""
    fmt = '%Y-%m-%dT%H:%M:%S'
    since, until = (now - timedelta(hours=hours)).strftime(fmt), now.strftime(fmt)
    conn = sqlite3.connect(f'file:{db}?mode=ro', uri=True, timeout=30)
    try:  # my-news DB 는 다른 프로젝트 소유라 ORM 모델이 없다. 값은 모두 바인딩으로 넘긴다
        rows = conn.execute(
            "SELECT sentiment, COUNT(*) FROM items WHERE sort_ts >= ? AND sort_ts < ? AND is_duplicate = 0 "
            "AND category = 'interested' AND asset LIKE '%btc%' AND sentiment IN ('negative', 'positive', 'neutral') "
            "GROUP BY sentiment", (since, until)).fetchall()
    finally:
        conn.close()
    return {k: dict(rows).get(k, 0) for k in ('negative', 'positive', 'neutral')}


def negative_pct(counts: dict[str, int]) -> float | None:
    """부정 ÷ (부정 + 긍정) %. 분류된 글이 MIN_RATED_ITEMS 보다 적으면 None."""
    rated = counts['negative'] + counts['positive']
    return None if rated < MIN_RATED_ITEMS else counts['negative'] / rated * 100


def news_negative_pct(db: Path, now: datetime, hours: int = 24) -> float | None:
    return negative_pct(news_counts(db, now, hours))


def news_activity(db: Path, now: datetime) -> dict:
    """최근 24시간 비트코인 관심 글 수와 7일 하루 평균. 활성도 = 24시간 글 수 ÷ 7일 하루 평균(화면 색 진하기)."""
    last = sum(news_counts(db, now).values())
    avg = sum(news_counts(db, now, hours=24 * 7).values()) / 7
    return activity_fields('news', last, avg)


def activity_fields(prefix: str, last_24h: int, avg_7d: float) -> dict:
    return {f'{prefix}_total_24h': last_24h, f'{prefix}_avg_7d': round(avg_7d, 1),
            f'{prefix}_activity_ratio': round(last_24h / avg_7d, 2) if avg_7d > 0 else None}


def cafe_sentiment(activity: dict | None, now: datetime) -> dict:
    """my-cafe 가 보낸 최근 24시간 글 분위기 개수. 파일이 오래됐거나 분류가 없으면 빈 dict."""
    if not activity or cafe_totals(activity, now) is None or not isinstance(activity.get('sentiment'), dict):
        return {}
    s = activity['sentiment']
    return {f'community_{k}_count': int(s.get(k, 0)) for k in ('negative', 'positive', 'neutral')}


def cafe_totals(activity: dict | None, now: datetime) -> tuple[int, float] | None:
    """(최근 24시간 글 수 합, 7일 하루 평균 합). 수집에 실패한 카페(7일 글 0개)는 빼고, 8시간 넘은 파일은 None."""
    if not activity:
        return None
    if now - datetime.fromisoformat(activity['measured_at']) > CAFE_MAX_AGE:
        return None
    vols = [v for v in activity['volumes'].values() if v.get('last_7d') and v.get('daily_avg_7d')]
    avg = sum(v['daily_avg_7d'] for v in vols)
    return None if avg <= 0 else (sum(v['last_24h'] for v in vols), avg)


def cafe_volume_ratio(activity: dict | None, now: datetime) -> float | None:
    """최근 24시간 글 수 ÷ 7일 하루 평균."""
    totals = cafe_totals(activity, now)
    return None if totals is None else totals[0] / totals[1]


# ── 시장 기대감: 투표의 상승, 선물 롱 계정을 '오른다'로 본다 ─────────────────

def binance_up(rows: list[dict]) -> dict[int, float]:
    """바이낸스 롱 계정 비율(0~1) → {시각(ms): 롱 %}."""
    return {int(r['timestamp']): float(r['longAccount']) * 100 for r in rows}


def bybit_up(body: dict) -> dict[int, float]:
    return {int(r['timestamp']): float(r['buyRatio']) * 100 for r in body['result']['list']}


def okx_up(body: dict) -> dict[int, float]:
    """OKX 는 롱÷숏 배수를 준다. 롱 % = 배수 ÷ (1 + 배수)."""
    return {int(ts): float(r) / (1 + float(r)) * 100 for ts, r in body['data']}


def latest(series: dict[int, float]) -> float | None:
    return series[max(series)] if series else None


def expectation(vote_up: float | None, binance: float | None, bybit: float | None, okx: float | None) -> dict:
    """시장 기대감 입력. expect_up_pct 는 있는 값들의 평균이고, 모두 없으면 빈 dict."""
    parts = {'expect_vote_up_pct': vote_up, 'expect_binance_long_pct': binance,
             'expect_bybit_long_pct': bybit, 'expect_okx_long_pct': okx}
    vals = [v for v in parts.values() if v is not None]
    if not vals:
        return {}
    rounded = {k: None if v is None else round(v, 1) for k, v in parts.items()}
    return {'expect_up_pct': round(sum(vals) / len(vals), 1), **rounded}


def seed_expect_history(series: list[dict[int, float]]) -> list[dict]:
    """기록이 없을 때 거래소들의 지난 1시간 비율을 시각별로 평균해 차트를 채운다."""
    times = sorted({t for s in series for t in s})[-EXPECT_KEEP:]
    out = []
    for t in times:
        vals = [s[t] for s in series if t in s]
        out.append({'t': datetime.fromtimestamp(t / 1000, timezone.utc).isoformat(), 'up': round(sum(vals) / len(vals), 1)})
    return out


def liq_usd(details: list[dict], since_ms: int) -> dict[str, float]:
    """OKX 청산 기록 중 since_ms 이후 강제청산된 금액(달러)을 롱·숏 포지션별로 합친다."""
    out = {'long': 0.0, 'short': 0.0}
    for d in details:
        if d.get('posSide') in out and int(d['ts']) >= since_ms:
            out[d['posSide']] += float(d['sz']) * OKX_CONTRACT_BTC * float(d['bkPx'])
    return out


def okx_liq_musd(now: datetime) -> dict[str, float]:
    """지난 1시간 OKX 롱·숏 청산 금액(백만 달러). 최근 것부터 한 쪽(100건)씩 거슬러 읽는다."""
    since = int((now - timedelta(hours=1)).timestamp() * 1000)
    total, after = {'long': 0.0, 'short': 0.0}, None
    for _ in range(LIQ_MAX_PAGES):
        body = fetch_json(OKX_LIQ_URL + (f'&after={after}' if after else ''))
        details = [d for g in body['data'] for d in g['details']]
        if not details:
            break
        page = liq_usd(details, since)
        total = {k: total[k] + page[k] for k in total}
        after = min(int(d['ts']) for d in details)
        if after < since:
            break
    return {k: round(v / 1e6, 1) for k, v in total.items()}


def oi_liq_marks(oi_rows: list[dict], klines: list[list]) -> dict[int, dict]:
    """{1시간 봉 시작(ms): {'liq_long' 또는 'liq_short': 줄어든 OI(백만 달러)}}.
    봉 시작 시각의 OI 와 1시간 뒤 OI 를 비교한다. 가격이 내렸으면 롱, 올랐으면 숏이 청산된 것으로 본다."""
    oi = {int(r['timestamp']): float(r['sumOpenInterestValue']) for r in oi_rows}
    out = {}
    for k in klines:
        t, o, c = int(k[0]), float(k[1]), float(k[4])
        before, after = oi.get(t), oi.get(t + HOUR_MS)
        if not before or after is None or not o:
            continue
        drop_pct, move_pct = (before - after) / before * 100, (c - o) / o * 100
        if drop_pct >= OI_DROP_PCT and abs(move_pct) >= PRICE_MOVE_PCT:
            out[t] = {'liq_long' if move_pct < 0 else 'liq_short': round((before - after) / 1e6)}
    return out


def mark_expect_history(hist: list[dict], marks: dict[int, dict]) -> list[dict]:
    """기록마다 직전 1시간 봉의 청산 표시를 새로 붙인다. 점의 시각을 정시로 내린 뒤 1시간 앞 봉을 본다."""
    out = []
    for p in hist:
        base = {k: v for k, v in p.items() if not k.startswith('liq_')}
        try:
            ms = int(datetime.fromisoformat(p['t']).timestamp() * 1000) // HOUR_MS * HOUR_MS
        except (KeyError, TypeError, ValueError):
            out.append(base)
            continue
        out.append({**base, **marks.get(ms - HOUR_MS, {})})
    return out


def binance_liq_marks() -> dict[int, dict]:
    n = EXPECT_KEEP + 2
    return oi_liq_marks(fetch_json(BINANCE_OI_URL.format(n=n)), fetch_json(BINANCE_KLINE_URL.format(n=n)))


def _try(name: str, fn):
    try:
        return fn()
    except Exception as exc:  # 출처 하나가 실패해도 나머지로 기대감을 낸다
        log.warning('시장 기대감 %s 입력 실패: %s', name, exc)
        return None


def expectation_inputs(has_history: bool, now: datetime) -> tuple[dict, list[dict]]:
    """(지금 기대감 입력, 기록이 없을 때 채울 지난 7일). 기록이 있으면 거래소는 마지막 1시간만 읽는다."""
    n = 1 if has_history else EXPECT_KEEP
    binance = _try('binance', lambda: binance_up(fetch_json(BINANCE_URL.format(n=n)))) or {}
    bybit = _try('bybit', lambda: bybit_up(fetch_json(BYBIT_URL.format(n=n)))) or {}
    okx = _try('okx', lambda: okx_up(fetch_json(OKX_URL))) or {}
    vote = _try('coingecko', lambda: fetch_json(COINGECKO_URL).get('sentiment_votes_up_percentage'))
    now_inputs = expectation(None if vote is None else float(vote), latest(binance), latest(bybit), latest(okx))
    liq = _try('okx 청산', lambda: okx_liq_musd(now))
    if now_inputs and liq is not None:
        now_inputs = {**now_inputs, 'long_liq_1h_musd': liq['long'], 'short_liq_1h_musd': liq['short']}
    seed = [] if has_history else seed_expect_history([s for s in (binance, bybit, okx) if s])
    return now_inputs, seed


def load_json(path: Path) -> dict | None:
    try:
        return json.loads(path.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return None


def write_atomic(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile('w', dir=path.parent, delete=False, encoding='utf-8', suffix='.tmp') as fh:
        json.dump(data, fh, ensure_ascii=False, indent=1)
    os.chmod(fh.name, 0o644)
    os.replace(fh.name, path)


def merge_daily(daily: dict, day: str, key: str) -> dict:
    """그날 마지막 판정을 남긴다(오늘 칸 = 현재 날씨). 오래된 날짜는 DAILY_KEEP 일까지만 둔다."""
    return dict(sorted({**daily, day: key}.items())[-DAILY_KEEP:])


def merge_detail(details: dict, day: str, snapshot: dict) -> dict:
    """그날 마지막 판정 시각의 수치를 남긴다(merge_daily 와 같은 시각)."""
    return dict(sorted({**details, day: snapshot}.items())[-DAILY_KEEP:])


def daily_trend(closes: list[float], sma50: list[float | None], i: int) -> int:
    """일봉 기준 추세: 50일 평균 위·아래와 30일 흐름이 같은 방향일 때만 상승/하락."""
    if sma50[i] is None or i < 30:
        return 0
    above, rising = closes[i] > sma50[i], closes[i] > closes[i - 30]
    return 1 if above and rising else -1 if not above and not rising else 0


def backfill_daily(chart: dict, counts_by_day: dict[str, dict[str, int]],
                   news_avg_by_day: dict[str, float] | None = None) -> dict[str, dict]:
    """지난 날짜의 날씨와 수치. 하루 종가 변화율·일봉 추세·그날 부정 비율로 고르고, 뇌우가 이틀 이어지면 폭풍.
    커뮤니티 글 수는 지난 날짜 기록이 없어 비워 둔다."""
    out: dict[str, dict] = {}
    prev_severe = False
    closes, sma50, dates = chart['closes'], chart['sma50'], chart['dates']
    for i in range(1, len(dates)):
        counts = counts_by_day.get(dates[i])
        if counts is None:
            continue
        chg = (closes[i] / closes[i - 1] - 1) * 100
        trend = daily_trend(closes, sma50, i)
        neg = negative_pct(counts)
        level = raw_level(chg, trend, neg, None)
        severe = level >= THUNDER
        extra = {f'news_{k}_count': v for k, v in counts.items()}
        avg = (news_avg_by_day or {}).get(dates[i])
        if avg:
            extra.update(activity_fields('news', sum(counts.values()), avg))
        out[dates[i]] = snapshot(WEATHERS[STORM if severe and prev_severe else level][0], None, chg, trend, neg,
                                 None, extra)
        prev_severe = severe
    return out


def snapshot(key: str, at: str | None, chg_24h: float, trend: int, neg_pct: float | None,
             volume_ratio: float | None, extra_inputs: dict | None) -> dict:
    """달력에서 날짜를 눌렀을 때 보여 줄 그날 수치. at 이 None 이면 일봉으로 채운 지난 날짜다."""
    return {'key': key, 'at': at, 'change_24h_pct': round(chg_24h, 2), 'trend_state': trend,
            'news_negative_pct': None if neg_pct is None else round(neg_pct, 1),
            'community_volume_ratio': None if volume_ratio is None else round(volume_ratio, 2),
            **(extra_inputs or {})}


def mood_fields(community_neg_pct: float | None, combined_pct: float | None) -> dict:
    return {'community_negative_pct': None if community_neg_pct is None else round(community_neg_pct, 1),
            'negative_pct': None if combined_pct is None else round(combined_pct, 1)}


def build(prev: dict | None, now: datetime, chg_24h: float, chg_1h: float, trend: int,
          neg_pct: float | None, volume_ratio: float | None, extra_inputs: dict | None = None,
          community_neg_pct: float | None = None, expect_history: list[dict] | None = None,
          liq_marks: dict[int, dict] | None = None) -> dict:
    """neg_pct 는 뉴스 부정 비율, community_neg_pct 는 커뮤니티 부정 비율. 판정은 둘의 평균(combined_negative)으로 한다.
    extra_inputs: 화면 그래프용 원값(뉴스 감성별 개수, 커뮤니티 글 수·평균·분위기 개수, 시장 기대감).
    expect_history: 시장 기대감 기록(없으면 이전 파일의 기록). 지금 expect_up_pct 가 있으면 한 점을 더한다.
    liq_marks: oi_liq_marks 결과. 주면 기록 전체의 청산 표시를 다시 붙이고, 없으면(조회 실패) 이전 표시를 둔다."""
    news_neg = neg_pct
    neg_pct = combined_negative(news_neg, community_neg_pct)
    raw = raw_level(chg_24h, trend, neg_pct, volume_ratio)
    emergency = chg_1h <= -5 or chg_24h <= -10
    state = next_state(prev.get('state') if prev else None, raw, now, emergency)
    key, name = WEATHERS[state['level']]
    point = {'t': now.isoformat(), 'key': key, 'chg': round(chg_24h, 2),
             'neg': None if neg_pct is None else round(neg_pct, 1),
             'vol': None if volume_ratio is None else round(volume_ratio, 2)}
    history = ((prev or {}).get('history') or [])[-(HISTORY_KEEP - 1):] + [point]
    expect_hist = expect_history if expect_history is not None else ((prev or {}).get('expect_history') or [])
    up = (extra_inputs or {}).get('expect_up_pct')
    if up is not None:
        expect_hist = expect_hist[-(EXPECT_KEEP - 1):] + [{'t': now.isoformat(), 'up': up}]
    if liq_marks is not None:
        expect_hist = mark_expect_history(expect_hist, liq_marks)
    day = now.astimezone(KST).date().isoformat()
    daily = merge_daily((prev or {}).get('daily') or {}, day, key)
    detail = merge_detail((prev or {}).get('daily_detail') or {}, day,
                          snapshot(key, now.isoformat(), chg_24h, trend, news_neg, volume_ratio,
                                   {**(extra_inputs or {}), **mood_fields(community_neg_pct, neg_pct)}))
    return {
        'generated_at': now.isoformat(), 'key': key, 'name': name,
        'reason': reason_text(chg_24h, trend, neg_pct, volume_ratio),
        'inputs': {'change_24h_pct': round(chg_24h, 2), 'change_1h_pct': round(chg_1h, 2), 'trend_state': trend,
                   'news_negative_pct': None if news_neg is None else round(news_neg, 1),
                   'community_volume_ratio': None if volume_ratio is None else round(volume_ratio, 2),
                   **(extra_inputs or {}), **mood_fields(community_neg_pct, neg_pct)},
        'state': state, 'history': history, 'expect_history': expect_hist,
        'daily': daily, 'daily_detail': detail,
    }


def run_backfill(days: int) -> int:
    """지난 days 일의 daily 를 채운다. 이미 있는 날짜(매시간 판정으로 남은 기록)는 덮어쓰지 않는다."""
    prev = load_json(OUT_PATH)
    if prev is None:
        log.error('먼저 한 번 정기 실행해 btc_weather.json 을 만든 뒤 backfill 한다')
        return 1
    chart = fetch_json(f'{API_BASE}/btc-status')['facts']['chart']
    today = datetime.now(KST).date()
    counts_by_day = {}
    for k in range(days + 6, 0, -1):  # 활성도의 7일 평균을 내려고 6일 더 읽는다
        day = today - timedelta(days=k)
        end = datetime(day.year, day.month, day.day, tzinfo=KST) + timedelta(days=1)
        counts_by_day[day.isoformat()] = news_counts(MYNEWS_DB, end.astimezone(timezone.utc))
    ordered = sorted(counts_by_day)
    news_avg = {d: sum(sum(counts_by_day[x].values()) for x in ordered[i - 6:i + 1]) / 7
                for i, d in enumerate(ordered) if i >= 6}
    filled = backfill_daily(chart, {d: counts_by_day[d] for d in ordered[6:]}, news_avg)
    keep = lambda d: dict(sorted(d.items())[-DAILY_KEEP:])  # noqa: E731
    prev_detail = prev.get('daily_detail') or {}
    hourly_days = {d for d, v in prev_detail.items() if v.get('at')}  # 매시간 판정으로 남은 날짜는 덮어쓰지 않는다
    fresh = {d: v for d, v in filled.items() if d not in hourly_days}
    daily = keep({**(prev.get('daily') or {}), **{d: v['key'] for d, v in fresh.items()}})
    detail = keep({**prev_detail, **fresh})
    write_atomic(OUT_PATH, {**prev, 'daily': daily, 'daily_detail': detail})
    log.info('backfill %d일: %s', len(filled), {d: v['key'] for d, v in filled.items()})
    return 0


def main() -> int:
    logging.basicConfig(level=logging.INFO, format='%(asctime)s %(levelname)s %(message)s')
    parser = argparse.ArgumentParser()
    parser.add_argument('--backfill', type=int, default=0, help='지난 N일의 날짜별 날씨를 채운다')
    args = parser.parse_args()
    if args.backfill:
        return run_backfill(args.backfill)
    now = datetime.now(timezone.utc)
    try:
        chg_24h, chg_1h, trend = price_inputs()
    except Exception as exc:  # 가격이 없으면 판정할 수 없다. 파일은 그대로 두고 실패 알림을 보낸다
        log.error('가격 입력 실패: %s', exc)
        return 1
    extra: dict = {}
    try:
        counts = news_counts(MYNEWS_DB, now)
        neg_pct = negative_pct(counts)
        extra.update({f'news_{k}_count': v for k, v in counts.items()})
    except sqlite3.Error as exc:
        log.warning('뉴스 입력 실패, 뉴스 없이 판정: %s', exc)
        neg_pct = None
    try:
        extra.update(news_activity(MYNEWS_DB, now))
    except sqlite3.Error as exc:
        log.warning('뉴스 활성도 계산 실패: %s', exc)
    activity = load_json(CAFE_PATH)
    totals = cafe_totals(activity, now)
    volume_ratio = None if totals is None else totals[0] / totals[1]
    if totals is not None:
        extra.update({'community_last_24h': totals[0], 'community_avg_7d': round(totals[1], 1)})
    mood = cafe_sentiment(activity, now)
    extra.update(mood)
    community_neg = negative_pct({k: mood.get(f'community_{k}_count', 0) for k in ('negative', 'positive', 'neutral')})
    prev = load_json(OUT_PATH)
    old_hist = (prev or {}).get('expect_history') or []
    expect, seed = expectation_inputs(bool(old_hist), now)
    extra.update(expect)
    marks = _try('바이낸스 OI 청산', binance_liq_marks)
    out = build(prev, now, chg_24h, chg_1h, trend, neg_pct, volume_ratio, extra, community_neg, old_hist or seed, marks)
    write_atomic(OUT_PATH, out)
    log.info('기상도 %s (%s) 저장', out['name'], out['reason'])
    return 0


if __name__ == '__main__':
    sys.exit(main())
