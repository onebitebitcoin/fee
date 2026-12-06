"""'지금 비트코인 상황' — 판정 계산, 데이터 수집, 템플릿 문장, LLM 해설 파일, API."""
import json
from datetime import date, datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.services import btc_status_facts as F
from backend.app.services import btc_status_service as S
from backend.app.services import btc_status_text as T

START = date(2012, 1, 1)
REALIZED = 400.0


def _series(closes: list[float], realized: float = REALIZED) -> F.Series:
    dates = [START + timedelta(days=i) for i in range(len(closes))]
    return F.Series(dates=dates, closes=closes, mvrvs=[c / realized for c in closes])


def _ramp(a: float, b: float, n: int) -> list[float]:
    return [a + (b - a) * i / n for i in range(1, n + 1)]


def _cycle() -> list[float]:
    """100 → 1000(고점) → 250(-75% 바닥) → 1200(신고가) → 300(-75%) 로 내려가는 중."""
    return [100.0] + _ramp(100, 1000, 400) + _ramp(1000, 250, 200) + _ramp(250, 1200, 300) + _ramp(1200, 300, 300)


def test_cycle_phase_records_only_finished_deep_bear_markets():
    s = _series(_cycle())
    p = F.cycle_phase(s)
    assert p['ath'] == pytest.approx(1200)
    assert p['drawdown_pct'] == pytest.approx(-75.0)
    assert p['days_since_ath'] == 300
    # 끝난 약세장(1000→250)만 바닥으로 센다. 지금 진행 중인 하락은 빠진다
    assert [b['drawdown_pct'] for b in p['past_bottoms']] == [-75.0]


def test_cycle_phase_ignores_shallow_corrections():
    p = F.cycle_phase(_series([100.0] + _ramp(100, 1000, 300) + _ramp(1000, 600, 100) + _ramp(600, 1100, 100)))
    assert p['past_bottoms'] == []


def test_valuation_zone_and_history_comparison():
    s = _series(_cycle())  # 마지막 MVRV = 300/400 = 0.75
    v = F.valuation(s)
    assert v['zone'] == '매우 쌈' and v['zone_index'] == 0
    assert v['realized_price'] == pytest.approx(REALIZED)
    assert v['vs_realized_pct'] == pytest.approx(-25.0)
    # 지금(300)보다 쌌던 마지막 날은 첫 약세장 바닥(250) 근처다. 최근 30일은 건너뛴다
    seen = date.fromisoformat(v['last_seen_this_low'])
    assert START + timedelta(days=401) < seen < START + timedelta(days=700)
    assert 0 < v['cheaper_days_pct'] < 50


def test_zone_boundaries():
    assert [F.zone_index(m) for m in (0.5, 1.0, 1.49, 1.5, 2.5, 3.5, 9)] == [0, 1, 1, 2, 3, 4, 4]


def test_trend_reads_sma50_and_30d_momentum():
    down = F.trend(_series(_cycle()))
    assert down['state'] == -1 and down['label'] == '하락' and down['above_sma50'] is False
    assert down['momentum_30d_pct'] < 0
    up = F.trend(_series([100.0] + _ramp(100, 500, 200)))
    assert up['state'] == 1 and up['label'] == '상승' and up['days_on_this_side'] > 100
    # 50일 평균 아래인데 30일 전보다는 오른 상태 = 혼조
    mixed = _ramp(100, 1000, 200) + _ramp(1000, 500, 40) + _ramp(500, 560, 31)
    assert F.trend_state(mixed, len(mixed) - 1) == 0


def test_analogs_count_separate_episodes_and_forward_outcomes():
    s = _series(_cycle())
    a = F.analogs(s)
    # 지금과 같은 상태(매우 쌈 + 하락)였던 날: 첫 번째 약세장 끝자락. 1년 뒤 결과가 있는 날만 센다
    assert a['days'] > 0 and a['episodes'] == 1
    assert a['up_pct'] == 100 and a['median_return_pct'] > 0
    assert a['worst_dip_pct'] <= a['median_dip_pct'] <= 0


def test_analogs_empty_when_no_matching_days():
    assert F.analogs(_series([100.0] + _ramp(100, 500, 500))) == {'days': 0, 'episodes': 0}


def test_recent_chart_pairs_closes_with_sma50():
    c = F.recent_chart(_series(_cycle()), days=60)
    assert len(c['dates']) == len(c['closes']) == len(c['sma50']) == 60
    assert c['closes'][-1] == 300 and c['sma50'][-1] > 300  # 하락 중이라 가격이 평균 아래
    assert c['sma50'][-1] == round(sum(_cycle()[-50:]) / 50)
    head = F.recent_chart(_series(_cycle()), days=10_000)
    assert head['sma50'][:49] == [None] * 49 and head['sma50'][49] is not None  # 앞 49일은 평균을 낼 수 없다
    assert head['sma200'][:199] == [None] * 199 and head['sma200'][199] is not None
    assert len(head['sma1400']) == len(head['closes'])


def test_compute_facts_rejects_short_history():
    with pytest.raises(ValueError, match='부족'):
        F.compute_facts(_series(_ramp(1, 2, 100)))


def test_with_live_price_fills_gap_and_recomputes_mvrv():
    dates = [date(2026, 12, 1), date(2026, 12, 2), date(2026, 12, 3)]
    out = S.with_live_price(dates, [100.0, 110.0, 120.0], [1.0, 1.1, 1.2], live=90.0, today=date(2026, 12, 5))
    assert out.dates[-2:] == [date(2026, 12, 4), date(2026, 12, 5)]
    assert out.closes[-2:] == [120.0, 90.0]
    assert out.mvrvs[-1] == pytest.approx(0.9)  # 실현가격 120/1.2 = 100 기준
    same_day = S.with_live_price(dates, [100.0, 110.0, 120.0], [1.0, 1.1, 1.2], live=130.0, today=date(2026, 12, 3))
    assert same_day.dates[-1] == date(2026, 12, 3) and same_day.closes[-1] == 130.0 and len(same_day.closes) == 3


def test_fetch_history_follows_pages_and_skips_missing_values():
    rows = [{'time': f'2015-01-{(i % 28) + 1:02d}T00:00:00Z', 'PriceUSD': '10', 'CapMVRVCur': '1'} for i in range(450)]
    pages = {'first': {'data': rows[:300] + [{'time': '2015-02-01T00:00:00Z', 'PriceUSD': None, 'CapMVRVCur': '1'}],
                       'next_page_url': 'https://next'},
             'https://next': {'data': rows[300:]}}

    def fake_get(url, params):
        return pages['first'] if url == S.COINMETRICS_URL else pages[url]

    dates, closes, mvrvs = S.fetch_history(fake_get)
    assert len(dates) == 450 and closes[0] == 10.0
    with pytest.raises(ValueError):
        S.parse_coinmetrics(rows[:10])


NOW = datetime(2026, 12, 6, 0, 0, tzinfo=timezone.utc)


def test_load_note_accepts_fresh_file_only(tmp_path):
    p = tmp_path / 'btc_note.json'
    assert S.load_note(p, NOW) is None
    p.write_text('not json')
    assert S.load_note(p, NOW) is None
    note = {'generated_at': (NOW - timedelta(hours=2)).isoformat(), 'headline': '약세장', 'model': 'sonnet'}
    p.write_text(json.dumps(note))
    got = S.load_note(p, NOW)
    assert got['headline'] == '약세장' and got['source'] == 'llm' and got['model'] == 'sonnet'
    p.write_text(json.dumps({**note, 'generated_at': (NOW - timedelta(hours=25)).isoformat()}))
    assert S.load_note(p, NOW) is None
    p.write_text(json.dumps({**note, 'headline': '  '}))
    assert S.load_note(p, NOW) is None


def test_get_btc_status_combines_history_live_price_and_note(tmp_path):
    S._history_cache._store.clear()
    S._status_cache._store.clear()
    closes = _cycle()
    rows = [{'time': (START + timedelta(days=i)).isoformat() + 'T00:00:00Z', 'PriceUSD': str(c),
             'CapMVRVCur': str(c / REALIZED)} for i, c in enumerate(closes)]
    last_day = START + timedelta(days=len(closes) - 1)

    def fake_get(url, params):
        return {'data': rows} if url == S.COINMETRICS_URL else {'price': '280'}

    now = datetime.combine(last_day + timedelta(days=1), datetime.min.time(), tzinfo=timezone.utc)
    out = S.get_btc_status(tmp_path / 'none.json', fake_get, now)
    S._history_cache._store.clear()
    S._status_cache._store.clear()
    assert out['facts']['price'] == 280.0
    assert out['history_as_of'] == last_day.isoformat()
    assert out['note'] is None and out['texts']['headline'].startswith('약세장')
    # 이력이 4년보다 짧으면 있는 기간 전체를 보낸다
    assert len(out['facts']['chart']['closes']) == min(F.CHART_DAYS, len(closes) + 1)


def test_texts_read_naturally():
    facts = F.compute_facts(_series(_cycle()))
    t = T.build_texts(facts)
    assert t['headline'] == '약세장 · 매우 쌈 · 하락 추세'
    assert '1,200달러' in t['phase'] and t['phase'].endswith('바닥은 최고 종가 대비 -75%였습니다.')
    assert '이후 처음입니다' in t['valuation']
    assert '50일 평균' in t['trend'] and '하락 추세가 끝난' in t['trend']
    assert '참고만' in t['analogs']  # 사례 1번뿐이면 주의 문구


def test_phase_text_shows_bottom_range():
    p = {'ath': 126199.6, 'ath_date': '2025-10-06', 'drawdown_pct': -66.4, 'days_since_ath': 426,
         'past_bottoms': [{'drawdown_pct': -93.1}, {'drawdown_pct': -77.2}]}
    assert T.phase_text(p) == ('최고 종가 126,200달러(2025년 10월 6일)보다 66% 낮고, 최고 종가를 기록한 지 426일째입니다.'
                               ' 과거 약세장 바닥은 최고 종가 대비 -77~-93%였습니다.')


def test_particle_follows_final_consonant():
    assert T.ieotdeon('하락') == "'하락'이었던" and T.ieotdeon('혼조') == "'혼조'였던"
    assert T.ieotdeon('상승') == "'상승'이었던"


def test_btc_status_api(mocker):
    mocker.patch.object(S, 'get_btc_status', return_value={'facts': {'price': 1}, 'note': None})
    r = TestClient(app).get('/api/v1/market/btc-status')
    assert r.status_code == 200 and r.json()['facts']['price'] == 1
    mocker.patch.object(S, 'get_btc_status', side_effect=RuntimeError('coinmetrics down'))
    r = TestClient(app).get('/api/v1/market/btc-status')
    assert r.status_code == 502 and 'coinmetrics down' in r.json()['detail']
