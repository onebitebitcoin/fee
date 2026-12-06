#!/usr/bin/env python3
"""비트코인 기상도 판정 — 서버 호스트의 사용자 타이머(lab-fee-btc-weather)가 매시간 실행한다.

입력(모두 최근 24시간):
1. 가격: 운영 API /api/v1/market/btc-24h 의 24시간 변화율과 마지막 1시간 변화율, /btc-status 의 50일 추세.
2. 뉴스: my-news DB(xfeed.db, 읽기 전용)에서 비트코인 관심 기사·트윗 중 부정 비율 = 부정 ÷ (부정 + 긍정).
3. 커뮤니티: Mac 의 my-cafe 가 4시간마다 푸시하는 cafe_activity.json 의 최근 24시간 글 수 ÷ 7일 하루 평균.
   8시간 넘게 갱신되지 않았으면 커뮤니티 항목은 빼고 판정한다.

판정은 날씨 6단계(맑음~폭풍)다. 날씨가 시간마다 들쭉날쭉하지 않도록
같은 판정이 두 번 연속 나와야 한 단계씩 움직인다. 1시간 -5% 이하 또는 24시간 -10% 이하 급락은 바로 반영한다.
날짜(한국 시간)마다 그날 가장 궂었던 날씨를 daily 에 남겨 기상도 달력에 쓴다.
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
DAILY_KEEP = 400
KST = timezone(timedelta(hours=9))
KEY_LEVEL = {k: i for i, (k, _) in enumerate(WEATHERS)}

log = logging.getLogger('btc_weather')


# ── 판정(순수 함수) ─────────────────────────────────────────────

def is_severe(chg_24h: float, neg_pct: float | None, volume_ratio: float | None) -> bool:
    """뇌우 조건: 24시간 -7% 넘게 하락, 또는 부정 기사 50% 이상이면서 커뮤니티 글이 평소 2배 이상."""
    if chg_24h <= -7:
        return True
    return neg_pct is not None and volume_ratio is not None and neg_pct >= 50 and volume_ratio >= 2


def raw_level(chg_24h: float, trend_state: int, neg_pct: float | None, volume_ratio: float | None) -> int:
    """이번 시간의 입력만으로 고른 날씨(0 맑음 ~ 4 뇌우). 폭풍은 지속 시간을 봐야 해서 next_state 가 정한다."""
    if is_severe(chg_24h, neg_pct, volume_ratio):
        return THUNDER
    neg = 35.0 if neg_pct is None else neg_pct  # 뉴스 항목이 없으면 중간값으로 본다
    if chg_24h <= -3 or neg >= 45:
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


def reason_text(chg_24h: float, trend_state: int, neg_pct: float | None, volume_ratio: float | None) -> str:
    parts = [f"24시간 {chg_24h:+.1f}%", {1: '상승 추세', -1: '하락 추세'}.get(trend_state, '추세 혼조')]
    if neg_pct is not None:
        parts.append(f"부정 기사 {neg_pct:.0f}%")
    if volume_ratio is not None and volume_ratio >= 1.3:
        parts.append(f"커뮤니티 글 평소 {volume_ratio:.1f}배")
    return ' · '.join(parts)


# ── 입력 모으기 ────────────────────────────────────────────────

def fetch_json(url: str) -> dict:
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


def news_negative_pct(db: Path, now: datetime, hours: int = 24) -> float | None:
    """now 까지 hours 시간 동안 비트코인 관심 기사·트윗의 부정 비율(%). DB 는 읽기 전용으로 연다."""
    fmt = '%Y-%m-%dT%H:%M:%S'
    since, until = (now - timedelta(hours=hours)).strftime(fmt), now.strftime(fmt)
    conn = sqlite3.connect(f'file:{db}?mode=ro', uri=True, timeout=30)
    try:  # my-news DB 는 다른 프로젝트 소유라 ORM 모델이 없다. 값은 모두 바인딩으로 넘긴다
        rows = conn.execute(
            "SELECT sentiment, COUNT(*) FROM items WHERE sort_ts >= ? AND sort_ts < ? AND is_duplicate = 0 "
            "AND category = 'interested' AND asset LIKE '%btc%' AND sentiment IN ('negative', 'positive') "
            "GROUP BY sentiment", (since, until)).fetchall()
    finally:
        conn.close()
    counts = dict(rows)
    rated = counts.get('negative', 0) + counts.get('positive', 0)
    return None if rated < MIN_RATED_ITEMS else counts.get('negative', 0) / rated * 100


def cafe_volume_ratio(activity: dict | None, now: datetime) -> float | None:
    """최근 24시간 글 수 ÷ 7일 하루 평균. 수집에 실패한 카페(7일 글 0개)는 뺀다."""
    if not activity:
        return None
    if now - datetime.fromisoformat(activity['measured_at']) > CAFE_MAX_AGE:
        return None
    vols = [v for v in activity['volumes'].values() if v.get('last_7d') and v.get('daily_avg_7d')]
    avg = sum(v['daily_avg_7d'] for v in vols)
    return None if avg <= 0 else sum(v['last_24h'] for v in vols) / avg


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
    """그날 가장 궂었던 날씨를 남긴다. 오래된 날짜는 DAILY_KEEP 일까지만 둔다."""
    cur = daily.get(day)
    merged = {**daily, day: key if cur is None or KEY_LEVEL[key] > KEY_LEVEL[cur] else cur}
    return dict(sorted(merged.items())[-DAILY_KEEP:])


def daily_trend(closes: list[float], sma50: list[float | None], i: int) -> int:
    """일봉 기준 추세: 50일 평균 위·아래와 30일 흐름이 같은 방향일 때만 상승/하락."""
    if sma50[i] is None or i < 30:
        return 0
    above, rising = closes[i] > sma50[i], closes[i] > closes[i - 30]
    return 1 if above and rising else -1 if not above and not rising else 0


def backfill_daily(chart: dict, neg_by_day: dict[str, float | None]) -> dict[str, str]:
    """지난 날짜의 날씨. 하루 종가 변화율·일봉 추세·그날 부정 비율로 고르고, 뇌우가 이틀 이어지면 폭풍."""
    out: dict[str, str] = {}
    prev_severe = False
    closes, sma50, dates = chart['closes'], chart['sma50'], chart['dates']
    for i in range(1, len(dates)):
        if dates[i] not in neg_by_day:
            continue
        chg = (closes[i] / closes[i - 1] - 1) * 100
        level = raw_level(chg, daily_trend(closes, sma50, i), neg_by_day[dates[i]], None)
        severe = level >= THUNDER
        out[dates[i]] = WEATHERS[STORM if severe and prev_severe else level][0]
        prev_severe = severe
    return out


def build(prev: dict | None, now: datetime, chg_24h: float, chg_1h: float, trend: int,
          neg_pct: float | None, volume_ratio: float | None) -> dict:
    raw = raw_level(chg_24h, trend, neg_pct, volume_ratio)
    emergency = chg_1h <= -5 or chg_24h <= -10
    state = next_state(prev.get('state') if prev else None, raw, now, emergency)
    key, name = WEATHERS[state['level']]
    history = ((prev or {}).get('history') or [])[-(HISTORY_KEEP - 1):] + [{'t': now.isoformat(), 'key': key}]
    daily = merge_daily((prev or {}).get('daily') or {}, now.astimezone(KST).date().isoformat(), key)
    return {
        'generated_at': now.isoformat(), 'key': key, 'name': name,
        'reason': reason_text(chg_24h, trend, neg_pct, volume_ratio),
        'inputs': {'change_24h_pct': round(chg_24h, 2), 'change_1h_pct': round(chg_1h, 2), 'trend_state': trend,
                   'news_negative_pct': None if neg_pct is None else round(neg_pct, 1),
                   'community_volume_ratio': None if volume_ratio is None else round(volume_ratio, 2)},
        'state': state, 'history': history, 'daily': daily,
    }


def run_backfill(days: int) -> int:
    """지난 days 일의 daily 를 채운다. 이미 있는 날짜(매시간 판정으로 남은 기록)는 덮어쓰지 않는다."""
    prev = load_json(OUT_PATH)
    if prev is None:
        log.error('먼저 한 번 정기 실행해 btc_weather.json 을 만든 뒤 backfill 한다')
        return 1
    chart = fetch_json(f'{API_BASE}/btc-status')['facts']['chart']
    today = datetime.now(KST).date()
    neg_by_day = {}
    for k in range(days, 0, -1):
        day = today - timedelta(days=k)
        end = datetime(day.year, day.month, day.day, tzinfo=KST) + timedelta(days=1)
        neg_by_day[day.isoformat()] = news_negative_pct(MYNEWS_DB, end.astimezone(timezone.utc))
    filled = backfill_daily(chart, neg_by_day)
    daily = dict(sorted({**filled, **(prev.get('daily') or {})}.items())[-DAILY_KEEP:])
    write_atomic(OUT_PATH, {**prev, 'daily': daily})
    log.info('backfill %d일: %s', len(filled), filled)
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
    try:
        neg_pct = news_negative_pct(MYNEWS_DB, now)
    except sqlite3.Error as exc:
        log.warning('뉴스 입력 실패, 뉴스 없이 판정: %s', exc)
        neg_pct = None
    volume_ratio = cafe_volume_ratio(load_json(CAFE_PATH), now)
    out = build(load_json(OUT_PATH), now, chg_24h, chg_1h, trend, neg_pct, volume_ratio)
    write_atomic(OUT_PATH, out)
    log.info('기상도 %s (%s) 저장', out['name'], out['reason'])
    return 0


if __name__ == '__main__':
    sys.exit(main())
