"""라이트닝 서비스 비활성화 설정 테스트."""
import copy

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.app.db.base import Base
from backend.app.db.models import AdminConfig
from backend.app.db.session import get_db
from backend.app.main import app
from backend.app.services.service_overrides import (
    DEFAULT_SERVICE_OVERRIDES,
    apply_overrides,
    load_overrides,
)


@pytest.fixture
def session_factory():
    engine = create_engine('sqlite://', future=True, connect_args={'check_same_thread': False}, poolclass=StaticPool)
    Base.metadata.create_all(bind=engine)
    return sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


@pytest.fixture
def client(session_factory):
    def override_get_db():
        db = session_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    yield TestClient(app)
    app.dependency_overrides.pop(get_db, None)


def _row(name, direction, enabled=True):
    return {
        'service_name': name, 'direction': direction, 'enabled': enabled,
        'fee_pct': 0.1, 'fee_fixed_sat': 5, 'min_amount_sat': 1000, 'max_amount_sat': 9000,
        'source_url': 'https://x', 'error': None,
    }


def test_load_creates_defaults(session_factory):
    db = session_factory()
    assert db.query(AdminConfig).filter(AdminConfig.key == 'service_overrides').first() is None
    data = load_overrides(db)
    assert data == DEFAULT_SERVICE_OVERRIDES
    assert db.query(AdminConfig).filter(AdminConfig.key == 'service_overrides').first() is not None


def test_apply_disables_both_directions_without_mutating_input():
    results = [_row('Boltz', 'onchain_to_ln'), _row('Boltz', 'ln_to_onchain'), _row('Strike', 'ln_to_onchain')]
    before = copy.deepcopy(results)
    out = apply_overrides(results, DEFAULT_SERVICE_OVERRIDES)
    assert results == before
    boltz = [r for r in out if r['service_name'] == 'Boltz']
    assert len(boltz) == 2
    for r in boltz:
        assert r['enabled'] is False
        assert r['fee_pct'] is None and r['fee_fixed_sat'] is None
        assert r['min_amount_sat'] is None and r['max_amount_sat'] is None
        assert r['error'] == DEFAULT_SERVICE_OVERRIDES['Boltz']['reason']
    strike = next(r for r in out if r['service_name'] == 'Strike')
    assert strike == before[2]


def test_apply_ignores_not_disabled():
    out = apply_overrides([_row('Boltz', None)], {'Boltz': {'disabled': False}})
    assert out[0]['enabled'] is True


def test_get_is_public(client):
    res = client.get('/api/v1/admin/service-overrides')
    assert res.status_code == 200
    assert res.json()['overrides']['Boltz']['disabled'] is True


def test_put_requires_password(client):
    body = {'overrides': {'Boltz': {'disabled': False}}}
    assert client.put('/api/v1/admin/service-overrides', json=body, headers={'X-Admin-Password': 'bad'}).status_code == 401
    assert client.put('/api/v1/admin/service-overrides', json=body).status_code == 422


def test_put_saves(client):
    body = {'overrides': {'Boltz': {'disabled': False}}}
    res = client.put('/api/v1/admin/service-overrides', json=body, headers={'X-Admin-Password': '0000'})
    assert res.status_code == 200
    assert client.get('/api/v1/admin/service-overrides').json()['overrides'] == {'Boltz': {'disabled': False}}
