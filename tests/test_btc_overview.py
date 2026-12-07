"""첫 화면 보강 — 24시간 가격 추이, 뉴스 키워드 파일, 두 API."""
import json
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.services import btc_trend_service, news_keywords

NOW = datetime(2026, 11, 9, 7, 30, tzinfo=timezone.utc)


def test_parse_klines_computes_change_from_first_open():
    rows = [[1794092400000, '100', '110', '90', '105'], [1794096000000, '105', '120', '95', '110']]
    t = btc_trend_service.parse_klines(rows)
    assert t['change_pct'] == pytest.approx(10.0)
    assert t['high'] == 120 and t['low'] == 90 and len(t['points']) == 2
    with pytest.raises(ValueError):
        btc_trend_service.parse_klines([])


def test_load_keywords_flags_stale_and_rejects_bad_files(tmp_path):
    p = tmp_path / 'btc_keywords.json'
    with pytest.raises(news_keywords.KeywordsUnavailable, match='없습니다'):
        news_keywords.load_keywords(p, NOW)
    p.write_text('{"rank": "x"}')
    with pytest.raises(news_keywords.KeywordsUnavailable, match='형식'):
        news_keywords.load_keywords(p, NOW)
    p.write_text(json.dumps({'generated_at': (NOW - timedelta(minutes=5)).isoformat(), 'total': 3, 'rank': []}))
    assert news_keywords.load_keywords(p, NOW)['stale'] is False
    p.write_text(json.dumps({'generated_at': (NOW - timedelta(hours=4)).isoformat(), 'total': 3, 'rank': []}))
    assert news_keywords.load_keywords(p, NOW)['stale'] is True


def test_load_keywords_stale_follows_latest_article_not_file_time(tmp_path):
    p = tmp_path / 'btc_issues.json'

    def write(latest_hours_ago):
        p.write_text(json.dumps({'generated_at': NOW.isoformat(), 'total': 3, 'rank': [],
                                 'latest_at': (NOW - timedelta(hours=latest_hours_ago)).isoformat()}))

    write(2)  # 수집 간격이 정상 범위(최대 1.9시간)를 조금 넘는 수준이면 지연이 아니다
    assert news_keywords.load_keywords(p, NOW)['stale'] is False
    write(4)  # 파일은 방금 만들어졌어도 새 기사가 4시간째 없으면 수집이 멈춘 것이다
    assert news_keywords.load_keywords(p, NOW)['stale'] is True
    p.write_text(json.dumps({'generated_at': NOW.isoformat(), 'total': 0, 'rank': [],
                             'latest_at': '2026-11-08T20:00:00'}))  # 시간대 표기가 없으면 UTC
    assert news_keywords.load_keywords(p, NOW)['stale'] is True


def test_btc_24h_api(mocker):
    mocker.patch.object(btc_trend_service, 'get_btc_24h_trend',
                        return_value={'source': 'binance', 'points': [], 'change_pct': -1.5})

    r = TestClient(app).get('/api/v1/market/btc-24h')
    assert r.status_code == 200
    body = r.json()
    assert body['price']['change_pct'] == -1.5
    assert 'derivatives' not in body and 'liquidations' not in body


def test_btc_24h_api_reports_price_failure(mocker):
    mocker.patch.object(btc_trend_service, 'get_btc_24h_trend', side_effect=RuntimeError('timeout'))
    r = TestClient(app).get('/api/v1/market/btc-24h')
    assert r.status_code == 502 and '가격 추이' in r.json()['detail']


def test_news_keywords_api(tmp_path, mocker):
    from backend.app.api.routes import news
    p = tmp_path / 'k.json'
    settings = mocker.Mock(mynews_keywords_path=p)
    mocker.patch.object(news, 'get_settings', return_value=settings)
    client = TestClient(app)
    assert client.get('/api/v1/news/keywords').status_code == 503
    p.write_text(json.dumps({'generated_at': datetime.now(timezone.utc).isoformat(), 'total': 1,
                             'rank': [{'name': 'ETF', 'count': 3, 'recent': 2, 'items': []}]}))
    r = client.get('/api/v1/news/keywords')
    assert r.status_code == 200 and r.json()['rank'][0]['name'] == 'ETF' and r.json()['stale'] is False


def test_load_weather_flags_stale_filters_daily_and_rejects_bad_files(tmp_path):
    from backend.app.services import btc_weather
    p = tmp_path / 'w.json'
    with pytest.raises(btc_weather.WeatherUnavailable, match='없습니다'):
        btc_weather.load_weather(p, NOW)
    p.write_text(json.dumps({'key': 'hail', 'generated_at': NOW.isoformat()}))
    with pytest.raises(btc_weather.WeatherUnavailable, match='형식'):
        btc_weather.load_weather(p, NOW)
    p.write_text(json.dumps({'key': 'storm', 'name': '폭풍', 'reason': '24시간 -14.8%',
                             'generated_at': (NOW - timedelta(hours=4)).isoformat(),
                             'daily': {'2026-11-08': 'storm', '2026-11-07': 'bogus'},
                             'daily_detail': {'2026-11-08': {'key': 'storm', 'change_24h_pct': -14.8}, '2026-11-07': {'key': 'x'}},
                             'history': [{'t': NOW.isoformat(), 'key': 'storm', 'neg': 54.0}, {'key': 'bad'}],
                             'expect_history': [{'t': NOW.isoformat(), 'up': 71.5, 'liq_long': 12.3}, {'t': 'x', 'up': None}]}))
    w = btc_weather.load_weather(p, NOW)
    assert w['stale'] is True and w['daily'] == {'2026-11-08': 'storm'} and w['name'] == '폭풍'
    assert list(w['daily_detail']) == ['2026-11-08'] and len(w['history']) == 1
    assert w['expect_history'] == [{'t': NOW.isoformat(), 'up': 71.5, 'liq_long': 12.3}]
    assert btc_weather.load_weather(p, NOW - timedelta(hours=2))['stale'] is False


def test_btc_weather_api(tmp_path, mocker):
    from backend.app.api.routes.market import overview
    p = tmp_path / 'w.json'
    mocker.patch.object(overview, 'get_settings', return_value=mocker.Mock(btc_weather_path=p))
    client = TestClient(app)
    assert client.get('/api/v1/market/btc-weather').status_code == 503
    p.write_text(json.dumps({'key': 'rain', 'name': '비', 'reason': 'r', 'generated_at': datetime.now(timezone.utc).isoformat()}))
    r = client.get('/api/v1/market/btc-weather')
    assert r.status_code == 200 and r.json()['key'] == 'rain' and r.json()['stale'] is False and r.json()['daily'] == {} and r.json()['daily_detail'] == {}
