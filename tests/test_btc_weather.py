"""서버 호스트 기상도 스크립트 — 날씨 판정, 한 단계씩 바뀌는 완충, 급락 즉시 반영, 날짜별 기록, 입력 집계."""
import json
import sqlite3
from datetime import datetime, timedelta, timezone

import scripts.btc_weather as wx

NOW = datetime(2026, 12, 6, 3, 0, tzinfo=timezone.utc)


def test_raw_level_picks_weather_from_price_trend_and_news():
    assert wx.raw_level(-10.1, -1, 49, None) == wx.THUNDER          # 하루 -7% 넘게 하락
    assert wx.raw_level(-1.0, -1, 52, 2.3) == wx.THUNDER            # 부정 50% 이상 + 글 평소 2배
    assert wx.raw_level(-1.0, -1, 52, 1.2) == wx.RAIN               # 글 수가 평소 수준이면 비까지
    assert wx.raw_level(-4.0, 1, 20, None) == wx.RAIN
    assert wx.raw_level(0.6, -1, 42, None) == wx.CLOUDY             # 지난주 11/29: 하락 추세, 변동 작음
    assert wx.raw_level(1.0, 1, 25, None) == wx.CLEAR
    assert wx.raw_level(1.0, 1, 35, None) == wx.PARTLY
    assert wx.raw_level(6.0, -1, 30, None) == wx.CLEAR              # 큰 반등은 추세와 상관없이 맑음
    assert wx.raw_level(0.0, 0, None, None) == wx.PARTLY            # 뉴스가 없으면 중간값으로 본다


def test_bad_mood_alone_stops_at_cloudy_when_price_is_up_3_percent():
    assert wx.raw_level(3.63, -1, 46, 1.34) == wx.CLOUDY            # 12/25: 가격은 오르는데 커뮤니티만 부정적
    assert wx.raw_level(3.0, 1, 46, None) == wx.CLOUDY              # 경계값 포함, 상승 추세여도 흐림
    assert wx.raw_level(6.0, -1, 46, None) == wx.CLOUDY             # 크게 올라도 분위기가 나쁘면 맑음은 아니다
    assert wx.raw_level(3.5, -1, 52, 2.3) == wx.CLOUDY              # 분위기만으로는 뇌우도 되지 않는다
    assert wx.raw_level(2.9, -1, 46, None) == wx.RAIN
    assert wx.raw_level(0.54, -1, 50.5, 1.32) == wx.RAIN            # 12/22: 가격이 거의 안 움직인 날


def test_weather_moves_one_step_only_after_two_same_readings():
    s1 = wx.next_state(None, wx.CLOUDY, NOW, emergency=False)
    assert s1['level'] == wx.CLOUDY
    s2 = wx.next_state(s1, wx.CLEAR, NOW + timedelta(hours=1), emergency=False)
    assert s2['level'] == wx.CLOUDY and s2['pending'] == wx.CLEAR   # 한 번은 지켜본다
    s3 = wx.next_state(s2, wx.CLEAR, NOW + timedelta(hours=2), emergency=False)
    assert s3['level'] == wx.PARTLY                                 # 두 번째에 한 단계만
    s4 = wx.next_state(s3, wx.RAIN, NOW + timedelta(hours=3), emergency=False)
    assert s4['level'] == wx.PARTLY                                 # 방향이 바뀌면 다시 지켜본다


def test_crash_jumps_immediately_and_long_thunder_becomes_storm():
    calm = {'level': wx.CLOUDY, 'pending': wx.CLOUDY, 'severe_since': None}
    s = wx.next_state(calm, wx.THUNDER, NOW, emergency=True)
    assert s['level'] == wx.THUNDER and s['severe_since'] == NOW.isoformat()
    later = wx.next_state(s, wx.THUNDER, NOW + timedelta(hours=25), emergency=False)
    assert later['pending'] == wx.STORM
    assert wx.next_state(later, wx.THUNDER, NOW + timedelta(hours=26), emergency=False)['level'] == wx.STORM
    assert wx.next_state(later, wx.RAIN, NOW + timedelta(hours=26), emergency=False)['severe_since'] is None


def test_build_writes_reason_history_and_last_weather_of_the_day():
    out = wx.build(None, NOW, -14.8, -0.4, -1, 54.0, 2.1)
    assert (out['key'], out['name']) == ('thunder', '뇌우')
    assert out['reason'] == '24시간 -14.8% · 하락 추세 · 부정 비율 54% · 커뮤니티 글 평소 2.1배'
    assert out['daily'] == {'2026-12-06': 'thunder'}
    calmer = {**out, 'state': {'level': wx.RAIN, 'pending': wx.RAIN, 'severe_since': None}}
    again = wx.build(calmer, NOW + timedelta(hours=1), -4.0, 0.1, -1, 40.0, None)
    assert again['key'] == 'rain' and again['daily'] == {'2026-12-06': 'rain'}  # 오늘 칸은 현재 날씨와 같다
    assert len(again['history']) == 2
    assert again['history'][-1] == {'t': (NOW + timedelta(hours=1)).isoformat(), 'key': 'rain', 'chg': -4.0, 'neg': 40.0, 'vol': None}


def test_build_passes_graph_inputs_through():
    out = wx.build(None, NOW, 0.3, 0.1, -1, 54.0, 1.4, {'news_negative_count': 54, 'community_last_24h': 1401})
    assert out['inputs']['news_negative_count'] == 54 and out['inputs']['community_last_24h'] == 1401
    assert out['inputs']['news_negative_pct'] == 54.0


def test_cafe_volume_ratio_skips_failed_cafes_and_stale_files():
    activity = {'measured_at': '2026-12-06T11:15+09:00', 'volumes': {
        '가투법': {'last_24h': 366, 'last_7d': 2605, 'daily_avg_7d': 372.1},
        '비트맨': {'last_24h': 992, 'last_7d': 4272, 'daily_avg_7d': 610.3},
        '디시 비갤': {'last_24h': 0, 'last_7d': 0, 'daily_avg_7d': 0.0},
    }}
    assert round(wx.cafe_volume_ratio(activity, NOW), 2) == round((366 + 992) / (372.1 + 610.3), 2)
    assert wx.cafe_volume_ratio(activity, NOW + timedelta(hours=9)) is None
    assert wx.cafe_volume_ratio(None, NOW) is None
    assert wx.cafe_totals(activity, NOW) == (366 + 992, 372.1 + 610.3)


def test_news_negative_pct_counts_btc_interested_items_in_window(tmp_path):
    db = tmp_path / 'x.db'
    conn = sqlite3.connect(db)
    conn.execute('CREATE TABLE items (sort_ts TEXT, is_duplicate INT, category TEXT, asset TEXT, sentiment TEXT)')
    rows = [('2026-12-06T01:00:00', 0, 'interested', 'btc', 'negative')] * 30 \
        + [('2026-12-06T01:00:00', 0, 'interested', 'btc,ai', 'positive')] * 10 \
        + [('2026-12-06T01:00:00', 1, 'interested', 'btc', 'positive')] * 50 \
        + [('2026-12-04T01:00:00', 0, 'interested', 'btc', 'positive')] * 50 \
        + [('2026-12-06T01:00:00', 0, 'not_interested', 'btc', 'positive')] * 50
    conn.executemany('INSERT INTO items VALUES (?,?,?,?,?)', rows)
    conn.commit()
    conn.close()
    assert wx.news_negative_pct(db, NOW) == 75.0
    assert wx.news_counts(db, NOW) == {'negative': 30, 'positive': 10, 'neutral': 0}
    assert wx.news_negative_pct(db, NOW - timedelta(hours=3)) is None  # 분류된 글이 30개 미만


def test_backfill_marks_second_thunder_day_as_storm_and_keeps_numbers():
    chart = {'dates': ['d0', 'd1', 'd2', 'd3'], 'closes': [100, 101, 90, 78], 'sma50': [None, None, None, None]}
    c = lambda n, p: {'negative': n, 'positive': p, 'neutral': 5}  # noqa: E731
    out = wx.backfill_daily(chart, {'d1': c(30, 70), 'd2': c(49, 51), 'd3': c(54, 46)})
    assert {d: v['key'] for d, v in out.items()} == {'d1': 'partly', 'd2': 'thunder', 'd3': 'storm'}
    assert out['d2']['change_24h_pct'] == -10.89 and out['d2']['news_negative_pct'] == 49.0
    assert out['d2']['news_negative_count'] == 49 and out['d2']['at'] is None


def test_daily_detail_keeps_the_last_moment_of_the_day():
    out = wx.build(None, NOW, -8.0, -0.4, -1, 54.0, None)
    assert out['daily_detail']['2026-12-06']['key'] == 'thunder'
    calmer = {**out, 'state': {'level': wx.RAIN, 'pending': wx.RAIN, 'severe_since': None}}
    again = wx.build(calmer, NOW + timedelta(hours=1), -4.0, 0.1, -1, 40.0, None)
    detail = again['daily_detail']['2026-12-06']
    assert (detail['key'], detail['change_24h_pct']) == ('rain', -4.0)  # 마지막 판정 시각의 수치
    assert detail['key'] == again['daily']['2026-12-06'] == again['key']


def test_next_day_starts_a_new_cell_and_keeps_the_previous_day_closing_weather():
    out = wx.build(None, NOW, -8.0, -0.4, -1, 54.0, None)
    calmer = {**out, 'state': {'level': wx.RAIN, 'pending': wx.RAIN, 'severe_since': None}}
    next_day = wx.build(calmer, NOW + timedelta(days=1), -4.0, 0.1, -1, 40.0, None)
    assert next_day['daily'] == {'2026-12-06': 'thunder', '2026-12-07': 'rain'}


def test_write_atomic_replaces_file(tmp_path):
    path = tmp_path / 'w.json'
    wx.write_atomic(path, {'key': 'rain'})
    wx.write_atomic(path, {'key': 'storm'})
    assert json.loads(path.read_text(encoding='utf-8')) == {'key': 'storm'}


def test_activity_fields_and_cafe_sentiment():
    assert wx.activity_fields('news', 900, 600.0) == {'news_total_24h': 900, 'news_avg_7d': 600.0, 'news_activity_ratio': 1.5}
    assert wx.activity_fields('news', 5, 0)['news_activity_ratio'] is None
    activity = {'measured_at': '2026-12-06T11:15+09:00',
                'volumes': {'가투법': {'last_24h': 366, 'last_7d': 2605, 'daily_avg_7d': 372.1}},
                'sentiment': {'negative': 120, 'positive': 80, 'neutral': 300}}
    assert wx.cafe_sentiment(activity, NOW) == {'community_negative_count': 120, 'community_positive_count': 80,
                                                'community_neutral_count': 300}
    assert wx.cafe_sentiment(activity, NOW + timedelta(hours=9)) == {}   # 오래된 파일
    assert wx.cafe_sentiment({**activity, 'sentiment': None}, NOW) == {}


def test_backfill_adds_news_activity_when_average_known():
    chart = {'dates': ['d0', 'd1'], 'closes': [100, 101], 'sma50': [None, None]}
    out = wx.backfill_daily(chart, {'d1': {'negative': 30, 'positive': 70, 'neutral': 50}}, {'d1': 100.0})
    assert out['d1']['news_total_24h'] == 150 and out['d1']['news_activity_ratio'] == 1.5


def test_community_mood_counts_equally_with_news_in_judgment():
    assert wx.combined_negative(40.0, 60.0) == 50.0
    assert wx.combined_negative(None, 60.0) == 60.0 and wx.combined_negative(None, None) is None
    # 뉴스 부정 40%만이면 흐림이지만, 커뮤니티 부정 60% 를 더하면 평균 50% 로 비
    calm = wx.build(None, NOW, -1.0, 0.0, -1, 40.0, 1.0)
    moody = wx.build(None, NOW, -1.0, 0.0, -1, 40.0, 1.0, None, 60.0)
    assert calm['key'] == 'cloudy' and moody['key'] == 'rain'
    assert moody['inputs']['news_negative_pct'] == 40.0
    assert moody['inputs']['community_negative_pct'] == 60.0 and moody['inputs']['negative_pct'] == 50.0
    assert moody['daily_detail']['2026-12-06']['negative_pct'] == 50.0
    assert moody['history'][-1]['neg'] == 50.0


def test_expectation_reads_long_and_up_votes_as_rising():
    assert wx.binance_up([{'timestamp': 1, 'longAccount': '0.7253'}]) == {1: 72.53}
    assert wx.bybit_up({'result': {'list': [{'timestamp': '2', 'buyRatio': '0.72'}]}}) == {2: 72.0}
    assert round(wx.okx_up({'data': [['3', '3']]})[3], 1) == 75.0          # 롱:숏 = 3:1 이면 롱 75%
    assert wx.latest({1: 60.0, 5: 70.0}) == 70.0 and wx.latest({}) is None
    out = wx.expectation(68.8, 72.5, None, 70.0)
    assert out['expect_up_pct'] == round((68.8 + 72.5 + 70.0) / 3, 1)
    assert out['expect_bybit_long_pct'] is None
    assert wx.expectation(None, None, None, None) == {}


def test_seed_history_averages_exchanges_by_hour():
    t0, t1 = 1796601600000, 1796605200000
    seed = wx.seed_expect_history([{t0: 70.0, t1: 72.0}, {t1: 74.0}])
    assert [p['up'] for p in seed] == [70.0, 73.0]
    assert seed[0]['t'] == datetime.fromtimestamp(t0 / 1000, timezone.utc).isoformat()


def test_build_appends_expectation_point_without_touching_judgment():
    plain = wx.build(None, NOW, -1.0, 0.0, -1, 40.0, 1.0)
    seed = [{'t': 'x', 'up': 71.0}]
    out = wx.build(None, NOW, -1.0, 0.0, -1, 40.0, 1.0, {'expect_up_pct': 69.0}, None, seed)
    assert out['key'] == plain['key'] and out['inputs']['negative_pct'] == plain['inputs']['negative_pct']
    assert out['expect_history'] == [{'t': 'x', 'up': 71.0}, {'t': NOW.isoformat(), 'up': 69.0}]
    assert out['inputs']['expect_up_pct'] == 69.0
    later = wx.build(out, NOW + timedelta(hours=1), -1.0, 0.0, -1, 40.0, 1.0)
    assert later['expect_history'] == out['expect_history']               # 기대감이 없으면 기록을 그대로 둔다


def test_okx_liquidation_splits_long_short_in_last_hour():
    since = 1_000_000
    details = [{'posSide': 'long', 'sz': '100', 'bkPx': '50000', 'ts': str(since + 5)},   # 100 × 0.01 × 5만 = 5만 달러
               {'posSide': 'short', 'sz': '20', 'bkPx': '50000', 'ts': str(since + 5)},
               {'posSide': 'long', 'sz': '100', 'bkPx': '50000', 'ts': str(since - 5)}]  # 1시간보다 오래됨
    assert wx.liq_usd(details, since) == {'long': 50000.0, 'short': 10000.0}


def test_oi_drop_with_price_move_marks_liquidation_side():
    h = wx.HOUR_MS
    oi = [{'timestamp': i * h, 'sumOpenInterestValue': v} for i, v in enumerate(['1e10', '9.6e9', '9.6e9', '9.2e9', '9.0e9'])]
    kl = [[0, '100', '0', '0', '95.7'],      # OI -4%, 가격 -4.3% → 롱 청산 400M
          [h, '100', '0', '0', '99.5'],      # OI 그대로 → 표시 없음
          [2 * h, '100', '0', '0', '102'],   # OI -4.2%, 가격 +2% → 숏 청산
          [3 * h, '100', '0', '0', '100.2']]  # OI -2.2% → 기준 미만
    marks = wx.oi_liq_marks(oi, kl)
    assert marks == {0: {'liq_long': 400}, 2 * h: {'liq_short': 400}}


def test_marks_attach_to_point_after_the_hour_and_replace_old_marks():
    t0 = datetime(2026, 12, 4, 22, 0, tzinfo=timezone.utc)
    ms = int(t0.timestamp() * 1000)
    hist = [{'t': (t0 + timedelta(hours=1, minutes=5)).isoformat(), 'up': 70.0},   # 23:05 점 ← 22시 봉
            {'t': (t0 + timedelta(hours=2)).isoformat(), 'up': 69.0, 'liq_short': 12}]
    out = wx.mark_expect_history(hist, {ms: {'liq_long': 331}})
    assert out == [{**hist[0], 'liq_long': 331}, {'t': hist[1]['t'], 'up': 69.0}]
    built = wx.build(None, NOW, -1.0, 0.0, -1, 40.0, 1.0, {'expect_up_pct': 69.0}, None, hist, None)
    assert built['expect_history'][1]['liq_short'] == 12                       # 조회 실패면 이전 표시를 둔다
