"""라이트닝 스왑 서비스 비활성화 설정 API."""
from __future__ import annotations

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from backend.app.api.routes.admin import _check_password
from backend.app.db.session import get_db
from backend.app.services.service_overrides import load_overrides, save_overrides

router = APIRouter()


class ServiceOverride(BaseModel):
    disabled: bool
    reason: str | None = None
    since: str | None = None
    source_url: str | None = None


class ServiceOverridesBody(BaseModel):
    overrides: dict[str, ServiceOverride]


@router.get('/service-overrides')
def get_service_overrides(db: Session = Depends(get_db)) -> dict:
    return {'overrides': load_overrides(db)}


@router.put('/service-overrides')
def put_service_overrides(
    body: ServiceOverridesBody,
    _: None = Depends(_check_password),
    db: Session = Depends(get_db),
) -> dict:
    data = {k: v.model_dump(exclude_none=True) for k, v in body.overrides.items()}
    return {'overrides': save_overrides(db, data)}
