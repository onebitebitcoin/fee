"""첫 화면 시세 카드 보강 — 24시간 가격 추이, '지금 비트코인 상황'(국면·가격 수준·추세·과거 비교), 비트코인 기상도."""
import logging

from fastapi import APIRouter, HTTPException

from backend.app.core.config import get_settings
from backend.app.services import btc_status_service, btc_trend_service
from backend.app.services.btc_weather import WeatherUnavailable, load_weather

logger = logging.getLogger(__name__)
router = APIRouter()


@router.get('/btc-24h')
def get_btc_24h() -> dict:
    try:
        trend = btc_trend_service.get_btc_24h_trend()
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f'가격 추이를 불러오지 못했습니다: {exc}') from exc
    return {'price': trend}


@router.get('/btc-status')
def get_btc_status() -> dict:
    try:
        return btc_status_service.get_btc_status(get_settings().btc_note_path)
    except Exception as exc:
        logger.warning('btc status failed: %s', exc)
        raise HTTPException(status_code=502, detail=f'비트코인 상황을 계산하지 못했습니다: {exc}') from exc


@router.get('/btc-weather')
def get_btc_weather() -> dict:
    try:
        return load_weather(get_settings().btc_weather_path)
    except WeatherUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
