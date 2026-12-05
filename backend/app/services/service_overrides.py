"""라이트닝 스왑 서비스 수동 비활성화(일시 중단) 설정.

admin_config 테이블의 key='service_overrides' 행에 JSON 으로 저장한다.
키는 lightning_scraper 결과의 service_name 과 정확히 같아야 한다.
"""
from __future__ import annotations

import copy
import json

from sqlalchemy.orm import Session

from backend.app.db.models import AdminConfig

OVERRIDES_KEY = 'service_overrides'

DEFAULT_SERVICE_OVERRIDES: dict[str, dict] = {
    'Boltz': {
        'disabled': True,
        'reason': '서비스 일시 중단(2026-08-03~, 보안 공격 대응). 재개 공지 전까지 경로에서 뺍니다',
        'since': '2026-08-03',
        'source_url': 'https://crypto.news/boltz-halts-swaps-as-ai-attacks-outpace-its-team/',
    },
    'Oksusu': {
        'disabled': True,
        'reason': '출시 전 비공개 베타(Corn Wallet). 일반 사용자가 아직 쓸 수 없습니다',
        'since': '2026-12-06',
        'source_url': 'https://team.oksu.su',
    },
}

_FEE_KEYS = ('fee_pct', 'fee_fixed_sat', 'min_amount_sat', 'max_amount_sat')


def _get_or_create_row(db: Session) -> AdminConfig:
    row = db.query(AdminConfig).filter(AdminConfig.key == OVERRIDES_KEY).first()
    if row is None:
        row = AdminConfig(
            key=OVERRIDES_KEY,
            value_json=json.dumps(DEFAULT_SERVICE_OVERRIDES, ensure_ascii=False),
            updated_source='default',
        )
        db.add(row)
        db.commit()
        db.refresh(row)
    return row


def load_overrides(db: Session) -> dict[str, dict]:
    """DB 설정을 읽는다. 행이 없으면 기본값으로 만들어 저장한 뒤 돌려준다."""
    row = _get_or_create_row(db)
    try:
        data = json.loads(row.value_json)
    except (TypeError, ValueError):
        return copy.deepcopy(DEFAULT_SERVICE_OVERRIDES)
    return data if isinstance(data, dict) else copy.deepcopy(DEFAULT_SERVICE_OVERRIDES)


def save_overrides(db: Session, overrides: dict[str, dict], source: str = 'admin') -> dict[str, dict]:
    row = _get_or_create_row(db)
    row.value_json = json.dumps(overrides, ensure_ascii=False)
    row.updated_source = source
    db.commit()
    return overrides


def apply_overrides(results: list[dict], overrides: dict[str, dict]) -> list[dict]:
    """disabled 서비스의 모든 방향 결과를 중단 상태로 바꾼 새 리스트를 돌려준다(입력은 변경하지 않는다)."""
    out: list[dict] = []
    for item in results:
        conf = overrides.get(item.get('service_name'))
        if not conf or not conf.get('disabled'):
            out.append(dict(item))
            continue
        new_item = dict(item)
        for key in _FEE_KEYS:
            new_item[key] = None
        new_item['enabled'] = False
        new_item['error'] = conf.get('reason') or '관리자가 일시 중단한 서비스입니다'
        if conf.get('source_url'):
            new_item['source_url'] = conf['source_url']
        new_item['disabled_by_override'] = True
        out.append(new_item)
    return out
