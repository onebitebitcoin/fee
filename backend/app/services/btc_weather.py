"""비트코인 기상도 파일을 읽는다.

서버 호스트 타이머(scripts/btc_weather.py)가 매시간 가격·뉴스·커뮤니티 입력으로 날씨를 판정해 `btc_weather.json` 을 쓰고,
운영 컨테이너는 그 폴더를 읽기 전용으로 마운트한다. 판정이 `STALE_AFTER` 보다 오래되면 응답에 stale 을 붙여
화면이 '갱신 지연'을 알리게 한다. 타이머가 매시간 돌므로 3시간이면 두 번 연속 실패한 상태다.
"""
from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

STALE_AFTER = timedelta(hours=3)
WEATHER_KEYS = ('clear', 'partly', 'cloudy', 'rain', 'thunder', 'storm')


class WeatherUnavailable(RuntimeError):
    pass


def load_weather(path: Path, now: datetime | None = None) -> dict:
    now = now or datetime.now(timezone.utc)
    try:
        data = json.loads(path.read_text(encoding='utf-8'))
    except FileNotFoundError as e:
        raise WeatherUnavailable('기상도 파일이 아직 없습니다') from e
    except (OSError, ValueError) as e:
        raise WeatherUnavailable(f'기상도 파일을 읽지 못했습니다: {e}') from e
    if not isinstance(data, dict) or data.get('key') not in WEATHER_KEYS or 'generated_at' not in data:
        raise WeatherUnavailable('기상도 파일 형식이 올바르지 않습니다')
    try:
        generated = datetime.fromisoformat(str(data['generated_at']))
    except ValueError as e:
        raise WeatherUnavailable(f'기상도 파일의 시각 형식이 올바르지 않습니다: {e}') from e
    daily = {d: k for d, k in (data.get('daily') or {}).items() if k in WEATHER_KEYS}
    detail = {d: v for d, v in (data.get('daily_detail') or {}).items()
              if isinstance(v, dict) and v.get('key') in WEATHER_KEYS}
    history = [h for h in (data.get('history') or []) if isinstance(h, dict) and h.get('key') in WEATHER_KEYS]
    expect = [{'t': str(h['t']), 'up': float(h['up']),
               **{k: float(h[k]) for k in ('liq_long', 'liq_short') if isinstance(h.get(k), (int, float))}}
              for h in (data.get('expect_history') or [])
              if isinstance(h, dict) and 't' in h and isinstance(h.get('up'), (int, float))]
    return {
        'key': data['key'], 'name': data.get('name', ''), 'reason': data.get('reason', ''),
        'generated_at': data['generated_at'], 'stale': now - generated > STALE_AFTER,
        'inputs': data.get('inputs') or {}, 'daily': daily, 'daily_detail': detail, 'history': history,
        'expect_history': expect,
    }
