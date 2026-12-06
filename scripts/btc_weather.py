#!/usr/bin/env python3
"""비트코인 기상도 판정 — 서버 호스트의 사용자 타이머(lab-fee-btc-weather)가 매시간 실행한다.

입력(모두 최근 24시간):
1. 가격: 운영 API /api/v1/market/btc-24h 의 24시간 변화율과 마지막 1시간 변화율, /btc-status 의 50일 추세.
2. 뉴스: my-news DB(xfeed.db, 읽기 전용)에서 비트코인 관심 기사·트윗 중 부정 비율 = 부정 ÷ (부정 + 긍정).
3. 커뮤니티: Mac 의 my-cafe 가 4시간마다 푸시하는 cafe_activity.json 의 최근 24시간 글 수 ÷ 7일 하루 평균과
   LLM 으로 분류한 글 분위기(부정 비율). 8시간 넘게 갱신되지 않았으면 커뮤니티 항목은 빼고 판정한다.
판정에 쓰는 '부정 비율'은 뉴스와 커뮤니티 부정 비율의 평균이다(한쪽만 있으면 그쪽 값).

판정은 날씨 6단계(맑음~폭풍)다. 날씨가 시간마다 들쭉날쭉하지 않도록
같은 판정이 두 번 연속 나와야 한 단계씩 움직인다. 1시간 -5% 이하 또는 24시간 -10% 이하 급락은 바로 반영한다.
날짜(한국 시간)마다 그날 가장 궂었던 날씨를 daily 에, 그 시각의 판정 수치를 daily_detail 에 남겨 기상도 달력에 쓴다.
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
COINNESS_URL = 'https://api.coinness.com/feed/v1/breaking-news?languageCode=ko&limit=30'
READER_MIN_VOTES = 500      # 독자 투표가 이보다 적으면 하락 비율을 쓰지 않는다
READER_KEEP = 24 * 7        # 평소 하락 비율을 내는 매시간 기록(7일)
READER_MIN_BASE = 24        # 평소 값을 정하려면 하루치 기록이 있어야 한다
READER_NEUTRAL = 35.0       # 평소와 같을 때 판정에 넣는 값(뉴스가 없을 때 쓰는 중간값과 같다)
READER_SCALE = 2.0          # 평소보다 하락 투표가 1%p 많으면 부정 비율을 2%p 올린다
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


def combined_negative(*pcts: float | None) -> float | None:
    """판정에 쓰는 부정 비율: 뉴스·커뮤니티·코인니스 독자 투표 부정 비율을 같은 비중으로 평균한다. 모두 없으면 None."""
    vals = [v for v in pcts if v is not None]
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


def reader_votes(items: list[dict], now: datetime, hours: int = 24) -> dict[str, int] | None:
    """코인니스 속보에 독자가 누른 상승(bull)·하락(bear) 투표를 최근 hours 시간만 합친다.
    코인니스 자체 홍보 글(제목에 '코인니스')과 공지(categoryId 4)는 시장 의견이 아니라서 뺀다."""
    since = now - timedelta(hours=hours)
    picked = [i for i in items
              if '코인니스' not in (i.get('title') or '') and i.get('categoryId') != 4
              and datetime.fromisoformat(i['publishAt']) >= since]
    if not picked:
        return None
    return {'bull': sum(int(i.get('bullCount') or 0) for i in picked),
            'bear': sum(int(i.get('bearCount') or 0) for i in picked)}


def reader_bear_pct(votes: dict[str, int] | None) -> float | None:
    total = (votes or {}).get('bull', 0) + (votes or {}).get('bear', 0)
    return None if total < READER_MIN_VOTES else round(votes['bear'] / total * 100, 1)


def reader_baseline(history: list[dict]) -> float | None:
    """지난 매시간 하락 비율의 평균. 독자 투표는 평소에도 상승 쪽으로 치우쳐 있어서(하락 30% 안팎) 이 값과 비교해야 한다."""
    vals = [h['pct'] for h in history if h.get('pct') is not None]
    return round(sum(vals) / len(vals), 1) if len(vals) >= READER_MIN_BASE else None


def reader_negative(bear_pct: float | None, baseline: float | None) -> float | None:
    """판정에 넣는 독자 부정 비율: 평소와 같으면 중간값, 평소보다 하락 투표가 많을수록 높아진다."""
    if bear_pct is None or baseline is None:
        return None
    return round(min(100.0, max(0.0, READER_NEUTRAL + (bear_pct - baseline) * READER_SCALE)), 1)


def reader_inputs(items: list[dict], now: datetime, history: list[dict]) -> dict:
    votes = reader_votes(items, now)
    if votes is None:
        return {}
    bear = reader_bear_pct(votes)
    base = reader_baseline(history)
    return {'reader_bull_count': votes['bull'], 'reader_bear_count': votes['bear'], 'reader_bear_pct': bear,
            'reader_baseline_pct': base, 'reader_negative_pct': reader_negative(bear, base)}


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


def merge_detail(details: dict, day: str, snapshot: dict) -> dict:
    """그날 가장 궂었던 시각의 수치를 남긴다. 같은 날씨가 다시 나오면 더 최근 수치로 바꾼다."""
    cur = details.get(day)
    keep = cur is not None and KEY_LEVEL[cur['key']] > KEY_LEVEL[snapshot['key']]
    return dict(sorted({**details, day: cur if keep else snapshot}.items())[-DAILY_KEEP:])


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
          community_neg_pct: float | None = None, reader: dict | None = None) -> dict:
    """neg_pct 는 뉴스 부정 비율, community_neg_pct 는 커뮤니티 부정 비율, reader 는 코인니스 독자 투표(reader_inputs).
    판정은 세 부정 비율의 평균(combined_negative)으로 한다.
    extra_inputs: 화면 그래프용 원값(뉴스 감성별 개수, 커뮤니티 글 수·평균·분위기 개수)."""
    news_neg = neg_pct
    reader = reader or {}
    neg_pct = combined_negative(news_neg, community_neg_pct, reader.get('reader_negative_pct'))
    extra_inputs = {**(extra_inputs or {}), **reader}
    raw = raw_level(chg_24h, trend, neg_pct, volume_ratio)
    emergency = chg_1h <= -5 or chg_24h <= -10
    state = next_state(prev.get('state') if prev else None, raw, now, emergency)
    key, name = WEATHERS[state['level']]
    point = {'t': now.isoformat(), 'key': key, 'chg': round(chg_24h, 2),
             'neg': None if neg_pct is None else round(neg_pct, 1),
             'vol': None if volume_ratio is None else round(volume_ratio, 2)}
    history = ((prev or {}).get('history') or [])[-(HISTORY_KEEP - 1):] + [point]
    reader_history = (prev or {}).get('reader_history') or []
    if reader.get('reader_bear_pct') is not None:
        reader_history = reader_history[-(READER_KEEP - 1):] + [{'t': now.isoformat(), 'pct': reader['reader_bear_pct']}]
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
        'state': state, 'history': history, 'reader_history': reader_history,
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
    try:
        reader = reader_inputs(fetch_json(COINNESS_URL), now, (prev or {}).get('reader_history') or [])
    except Exception as exc:  # 코인니스는 비공개 API 라 바뀔 수 있다. 실패하면 독자 투표 없이 판정한다
        log.warning('코인니스 독자 투표 입력 실패, 투표 없이 판정: %s', exc)
        reader = {}
    out = build(prev, now, chg_24h, chg_1h, trend, neg_pct, volume_ratio, extra, community_neg, reader)
    write_atomic(OUT_PATH, out)
    log.info('기상도 %s (%s) 저장', out['name'], out['reason'])
    return 0


if __name__ == '__main__':
    sys.exit(main())
