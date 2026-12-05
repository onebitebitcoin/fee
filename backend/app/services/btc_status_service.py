"""'지금 비트코인 상황' 카드 데이터 — 일봉 이력·MVRV(Coin Metrics) + 현재가(바이낸스)로 판정값과 문장을 만든다.

- 일봉 종가와 MVRV 는 Coin Metrics Community API(무료, 출처 표기·비영리 조건)에서 2011년부터 받고 6시간 캐시한다.
  이 데이터는 하루 정도 늦게 갱신되므로, 마지막 날 이후는 바이낸스 현재가를 오늘 종가로 붙이고
  MVRV 는 마지막 실현가격(종가 ÷ MVRV)으로 다시 계산한다. 실현가격은 하루 사이에 1% 안팎만 움직인다.
- LLM 해설은 서버 호스트의 타이머(scripts/btc_status_note.py, claude -p)가 이 API 의 판정값으로 써서 파일로 넣는다.
  컨테이너에는 claude 가 없기 때문이다. 해설 파일이 없거나 오래되면 템플릿 문장만 내보낸다.
"""
from __future__ import annotations

import json
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable

import requests

from backend.app.services.btc_status_facts import Series, compute_facts
from backend.app.services.btc_status_text import build_texts
from backend.app.services.cache import _TtlCache

COINMETRICS_URL = 'https://community-api.coinmetrics.io/v4/timeseries/asset-metrics'
BINANCE_TICKER = 'https://api.binance.com/api/v3/ticker/price'
HISTORY_FROM = '2011-01-01'
NOTE_MAX_AGE = timedelta(hours=24)  # 해설 타이머는 6시간마다 돈다. 하루 넘게 새 해설이 없으면 템플릿으로 돌아간다

_history_cache = _TtlCache(ttl=6 * 3600)
_status_cache = _TtlCache(ttl=300)

HttpGet = Callable[[str, dict], Any]


def _default_get(url: str, params: dict) -> Any:
    resp = requests.get(url, params=params, timeout=20)
    resp.raise_for_status()
    return resp.json()


def parse_coinmetrics(rows: list[dict]) -> tuple[list[date], list[float], list[float]]:
    """가격과 MVRV 가 모두 있는 날만 남긴다."""
    dates, closes, mvrvs = [], [], []
    for r in rows:
        if r.get('PriceUSD') in (None, '') or r.get('CapMVRVCur') in (None, ''):
            continue
        dates.append(date.fromisoformat(r['time'][:10]))
        closes.append(float(r['PriceUSD']))
        mvrvs.append(float(r['CapMVRVCur']))
    if len(dates) < 400:
        raise ValueError('Coin Metrics 일봉 데이터가 부족합니다')
    return dates, closes, mvrvs


def fetch_history(http_get: HttpGet) -> tuple[list[date], list[float], list[float]]:
    params = {'assets': 'btc', 'metrics': 'PriceUSD,CapMVRVCur', 'frequency': '1d',
              'start_time': HISTORY_FROM, 'page_size': 10000}
    rows: list[dict] = []
    body = http_get(COINMETRICS_URL, params)
    rows.extend(body.get('data', []))
    while body.get('next_page_url'):
        body = http_get(body['next_page_url'], {})
        rows.extend(body.get('data', []))
    return parse_coinmetrics(rows)


def with_live_price(dates: list[date], closes: list[float], mvrvs: list[float],
                    live: float, today: date) -> Series:
    """이력 마지막 날 다음부터 오늘까지는 현재가로 채운다(이력 끝이 오늘이면 오늘 값을 현재가로 바꾼다)."""
    realized = closes[-1] / mvrvs[-1]
    d, c, m = list(dates), list(closes), list(mvrvs)
    if d[-1] >= today:
        d, c, m = d[:-1], c[:-1], m[:-1]
    day = d[-1] + timedelta(days=1)
    while day <= today:
        d.append(day)
        c.append(live if day == today else c[-1])
        m.append((live if day == today else c[-1]) / realized)
        day += timedelta(days=1)
    return Series(dates=d, closes=c, mvrvs=m)


def load_note(path: Path, now: datetime) -> dict | None:
    """호스트 타이머가 쓴 LLM 해설. 없거나 형식이 틀리거나 하루가 지났으면 None."""
    try:
        data = json.loads(path.read_text(encoding='utf-8'))
        generated = datetime.fromisoformat(str(data['generated_at']).replace('Z', '+00:00'))
        headline, body = str(data['headline']).strip(), str(data['body']).strip()
    except (OSError, ValueError, KeyError, TypeError):
        return None
    if not headline or not body or now - generated > NOTE_MAX_AGE:
        return None
    return {'headline': headline, 'body': body, 'generated_at': generated.isoformat(),
            'model': data.get('model'), 'source': 'llm'}


def get_btc_status(note_path: Path, http_get: HttpGet = _default_get, now: datetime | None = None) -> dict:
    now = now or datetime.now(timezone.utc)

    def compute() -> dict:
        dates, closes, mvrvs = _history_cache.get_or_compute('cm_history', lambda: fetch_history(http_get))
        live = float(http_get(BINANCE_TICKER, {'symbol': 'BTCUSDT'})['price'])
        series = with_live_price(dates, closes, mvrvs, live, now.date())
        facts = compute_facts(series)
        return {
            'facts': facts,
            'texts': build_texts(facts),
            'computed_at': now.isoformat(),
            'history_as_of': dates[-1].isoformat(),
            'sources': ['Coin Metrics Community (CC BY-NC 4.0)', 'Binance'],
        }

    status = _status_cache.get_or_compute('btc_status', compute)
    return {**status, 'note': load_note(note_path, now)}
