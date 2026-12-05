"""Admin API — 게이트맨 레지스트리 관리 + 공지사항 조회."""
from __future__ import annotations

import json
import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy.orm import Session

from backend.app.db.carf_seed import seed_carf_exchanges
from backend.app.db.models import AdminConfig, ExchangeNotice
from backend.app.db.session import get_db
from backend.app.services.crawl_service import CrawlService

logger = logging.getLogger(__name__)


def _iso_utc(dt: datetime | None) -> str | None:
    """naive datetime을 UTC ISO 문자열로 반환 (timezone 정보 보장)."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat()

ADMIN_PASSWORD = '0000'
REGISTRY_KEY = 'gateman_registry'

router = APIRouter()

# ── default registry (mirrors frontend gatemanRegistry.ts) ────────────────────

DEFAULT_REGISTRY: dict = {
    'domestic': {
        'upbit': [
            {'label': '출금 주소 사전 등록 필수', 'desc': 'My Wallet에 출금 주소를 미리 등록해야 합니다.', 'level': 'required', 'condition': None, 'source': '업비트 고객센터 / 금융정보분석원(FIU) 가이드라인'},
            {'label': '본인 명의 지갑만 허용', 'desc': '타인 명의 거래소 주소 또는 서비스 주소로 출금이 불가합니다.', 'level': 'required', 'condition': None, 'source': '특정금융정보법 시행령(트래블룰, 가상자산 이전 시 정보제공)'},
            {'label': '출금 주소 심사 1~3일 소요', 'desc': '1:1 문의를 통한 출금 주소 등록 심사에 10시간~3일이 소요될 수 있습니다. 미신고 거래소 주소는 등록 불가합니다.', 'level': 'conditional', 'condition': '신규 주소 등록 시', 'source': '업비트 고객센터 정책'},
            {'label': '원화 입금 후 출금 지연', 'desc': '첫 원화 입금 시 72시간, 이후 각 입금마다 24시간 동안 해당 금액 상당의 가상자산 출금이 제한됩니다. 지연 시간은 거래소별로 다를 수 있습니다.', 'level': 'conditional', 'condition': '원화 입금 시', 'source': '거래소 공통 표준내규(금융위원회, 2026-04-08 개정)'},
            {'label': '고액 출금 시 자금 출처 증명', 'desc': '일정 금액 이상 출금 시 자금 출처 서류 제출이 요구될 수 있습니다.', 'level': 'conditional', 'condition': '대규모 출금 시', 'source': '특금법 제5조의2 (고객 확인 의무)'},
        ],
        'bithumb': [
            {'label': '출금 주소 사전 등록 필수', 'desc': '출금 주소를 주소록에 미리 등록해야 합니다. 2025년 4월부터 100만원 미만 출금도 주소 사전 등록이 필요합니다.', 'level': 'required', 'condition': None, 'source': '빗썸 공지사항 2025.04 / 금융정보분석원 가이드라인'},
            {'label': 'KYC 실명 인증 필수', 'desc': '본인 인증이 완료된 계정에서만 출금 가능합니다.', 'level': 'required', 'condition': None, 'source': '특금법 제5조의2 (고객 확인 의무)'},
            {'label': '원화 입금 후 출금 지연', 'desc': '원화 입금 후 일정 시간 동안 해당 금액 상당의 가상자산 출금이 제한됩니다. 지연 시간은 거래소별로 다를 수 있습니다.', 'level': 'conditional', 'condition': '원화 입금 시', 'source': '거래소 공통 표준내규(금융위원회, 2026-04-08 개정)'},
            {'label': '트래블룰', 'desc': '100만원 이상 출금 시 수신 지갑 소유자 정보를 입력해야 합니다. 2026-08-11 금융위원회가 모든 금액으로 확대하는 개정안을 의결했습니다(공포 6개월 뒤 시행, 해외 사업자로의 이전은 저위험 사업자에 한해 허용, 1천만원 이상은 금융정보분석원 보고).', 'level': 'conditional', 'condition': '100만원 이상 출금 시', 'source': '특정금융정보법 시행령(트래블룰, 가상자산 이전 시 정보제공) / FATF Recommendation 16 / https://fsc.go.kr/eng/pr010101/87500'},
            {'label': '고액 출금 자금 출처 증명', 'desc': '고액 출금 시 자금 출처 서류 제출이 요구될 수 있습니다.', 'level': 'conditional', 'condition': '고액 출금 시', 'source': '특금법 제5조의2 / 자금세탁방지법'},
        ],
        'korbit': [
            {'label': '출금 주소 사전 등록 필수', 'desc': '100만원 이상 개인지갑 출금 시 주소를 미리 등록해야 합니다. 100만원 미만은 자유 출금 가능합니다.', 'level': 'required', 'condition': None, 'source': '디지털엑스(구 코빗) 고객센터 / 금융정보분석원 가이드라인'},
            {'label': 'KYC 실명 인증 필수', 'desc': '본인 인증 완료 필요합니다.', 'level': 'required', 'condition': None, 'source': '특금법 제5조의2 (고객 확인 의무)'},
            {'label': '원화 입금 후 출금 지연', 'desc': '신규 고객은 첫 원화 입금 후 72시간, 기존 고객은 각 원화 입금 후 24시간 해당 금액 상당의 가상자산 출금이 제한됩니다. 지연 시간은 거래소별로 다를 수 있습니다.', 'level': 'conditional', 'condition': '원화 입금 시', 'source': '거래소 공통 표준내규(금융위원회, 2026-04-08 개정)'},
            {'label': '트래블룰', 'desc': '100만원 이상 출금 시 수신자 정보 제출이 필요합니다. 2026-08-11 금융위원회가 모든 금액으로 확대하는 개정안을 의결했습니다(공포 6개월 뒤 시행, 해외 사업자로의 이전은 저위험 사업자에 한해 허용, 1천만원 이상은 금융정보분석원 보고).', 'level': 'conditional', 'condition': '100만원 이상 출금 시', 'source': '특정금융정보법 시행령(트래블룰, 가상자산 이전 시 정보제공) / FATF Recommendation 16 / https://fsc.go.kr/eng/pr010101/87500'},
        ],
        'coinone': [
            {'label': '출금 주소 사전 등록 필수', 'desc': '안심 주소록에 출금 주소를 등록해야 합니다. 담당자 심사 후 승인되며 수일이 소요될 수 있습니다.', 'level': 'required', 'condition': None, 'source': '코인원 고객센터 / 금융정보분석원 가이드라인'},
            {'label': '최초 원화 입금 후 72시간 출금 금지', 'desc': '가입 후 첫 원화 입금 시 입금 시점부터 72시간 동안 가상자산 출금이 불가합니다. 이후 매 원화 입금마다 24시간 출금 제한이 적용됩니다. 지연 시간은 거래소별로 다를 수 있습니다.', 'level': 'conditional', 'condition': '최초 원화 입금 시', 'source': '거래소 공통 표준내규(금융위원회, 2026-04-08 개정) / 코인원 72시간 출금지연제'},
            {'label': '자금 출처 증명', 'desc': '고액 출금 시 자금 출처 서류 제출이 필요합니다.', 'level': 'conditional', 'condition': '고액 출금 시', 'source': '특금법 제5조의2 (고객 확인 의무)'},
        ],
        'gopax': [
            {'label': '출금 주소 사전 등록 필수', 'desc': '출금 주소를 미리 등록해야 합니다. 관리자 증빙 심사 후 승인됩니다.', 'level': 'required', 'condition': None, 'source': '고팍스 고객센터 / 금융정보분석원 가이드라인'},
            {'label': 'KYC 실명 인증 필수', 'desc': '본인 인증이 완료된 계정에서만 출금 가능합니다.', 'level': 'required', 'condition': None, 'source': '특금법 제5조의2 (고객 확인 의무)'},
            {'label': '원화 입금 후 출금 지연', 'desc': '원화 입금 후 일정 시간 동안 해당 금액 상당의 가상자산 출금이 제한됩니다. 지연 시간은 거래소별로 다를 수 있습니다.', 'level': 'conditional', 'condition': '원화 입금 시', 'source': '거래소 공통 표준내규(금융위원회, 2026-04-08 개정)'},
            {'label': '트래블룰', 'desc': '100만원 이상 출금 시 수신자 정보 입력이 필요합니다. 2026-08-11 금융위원회가 모든 금액으로 확대하는 개정안을 의결했습니다(공포 6개월 뒤 시행, 해외 사업자로의 이전은 저위험 사업자에 한해 허용, 1천만원 이상은 금융정보분석원 보고).', 'level': 'conditional', 'condition': '100만원 이상 출금 시', 'source': '특정금융정보법 시행령(트래블룰, 가상자산 이전 시 정보제공) / FATF Recommendation 16 / https://fsc.go.kr/eng/pr010101/87500'},
        ],
    },
    'global': {
        'binance': [
            {'label': 'KYC 인증 (Level 1 이상)', 'desc': '신분증 인증이 완료되어야 입출금이 가능합니다. 미인증 시 출금 불가.', 'level': 'required', 'condition': None, 'source': 'Binance Terms of Service / FATF 권고안'},
            {'label': '일일 출금 한도', 'desc': '미인증: 0.06 BTC/day, 고급 인증(Level 2): 100 BTC/day (2021년 공개 기준, 현재 값은 인증 센터에서 확인)', 'level': 'info', 'condition': None, 'source': 'Binance Help Center — Updates to Daily Withdrawal Limits (2021년 보도 기준)'},
            {'label': '트래블룰', 'desc': '한국 이용자의 경우 특정 거래소로 출금 시 수신자 정보 입력이 필요합니다. 2026-08-11 금융위원회가 모든 금액으로 확대하는 개정안을 의결했습니다(공포 6개월 뒤 시행, 해외 사업자로의 이전은 저위험 사업자에 한해 허용, 1천만원 이상은 금융정보분석원 보고).', 'level': 'conditional', 'condition': '한국 KYC 완료 사용자', 'source': 'FATF Recommendation 16 / 특정금융정보법 시행령(트래블룰, 가상자산 이전 시 정보제공)'},
        ],
        'okx': [
            {'label': 'KYC 인증 필수', 'desc': '개인 신원 인증 완료 필요합니다.', 'level': 'required', 'condition': None, 'source': 'OKX Terms of Service / FATF 권고안'},
            {'label': '일일 출금 한도', 'desc': '공식 한도는 계정의 인증 등급 화면에서 확인하세요. 도움말 문서마다 값이 달라 수치를 싣지 않습니다. (확인 필요)', 'level': 'info', 'condition': None, 'source': 'OKX Help Center (공식 한도 확인 필요)'},
            {'label': '신규 주소 24시간 지연 (확인 필요)', 'desc': '새로 등록한 주소의 출금 지연 시간은 공식 근거를 찾지 못했습니다. (확인 필요)', 'level': 'conditional', 'condition': '신규 주소 등록 시', 'source': '공식 근거 확인 필요'},
        ],
        'bybit': [
            {'label': 'KYC 인증 필수', 'desc': '거주 국가 및 신분 인증 필요합니다.', 'level': 'required', 'condition': None, 'source': 'Bybit Terms of Service / FATF 권고안'},
            {'label': '신규 주소 출금 잠금 (켰을 때 24시간)', 'desc': '신규 주소 출금 잠금 기능을 켜면 새 주소로 24시간 동안 출금이 제한됩니다. 또한 비밀번호·이메일·2FA를 변경하면 24시간 동안 출금이 제한됩니다.', 'level': 'conditional', 'condition': '신규 주소 출금 잠금 사용 또는 보안 설정 변경 시', 'source': 'Bybit Help Center — How to Manage Your Withdrawal Address Book (https://www.bybit.com/en/help-center/article/How-to-Manage-Your-Withdrawal-Address-Book)'},
            {'label': '일일 출금 한도', 'desc': 'KYC 미완료: 20,000 USDT/day, Standard KYC: 1,000,000 USDT/day, Advanced KYC: 2,000,000 USDT/day', 'level': 'info', 'condition': None, 'source': 'Bybit Help Center — Individual KYC FAQ (https://www.bybit.com/en/help-center/article/Individual-KYC-FAQ)'},
        ],
        'bitget': [
            {'label': 'KYC 인증 필수', 'desc': '신분증 인증이 필요합니다.', 'level': 'required', 'condition': None, 'source': 'Bitget Terms of Service / FATF 권고안'},
            {'label': '일일 출금 한도', 'desc': '미인증: $20,000/day (비공식 자료 기준), KYC 완료(VIP0): 3,000,000 USDT/day, 최고 등급 VIP5: 12,000,000 USDT/day', 'level': 'info', 'condition': None, 'source': 'Bitget — Mandatory KYC and Withdrawal Limit Policy (https://www.bitget.com/support/articles/12560603808893)'},
            {'label': '신규 주소 24시간 지연 (확인 필요)', 'desc': '새로 추가한 주소의 출금 지연 시간은 공식 근거를 찾지 못했습니다. (확인 필요)', 'level': 'conditional', 'condition': '신규 주소 등록 시', 'source': '공식 근거 확인 필요'},
        ],
        'kraken': [
            {'label': 'KYC 인증 필수 (표준 인증 이상)', 'desc': '주소 및 신분 증명 완료 필요합니다.', 'level': 'required', 'condition': None, 'source': 'Kraken — Verification levels and limits / FATF 권고안'},
            {'label': '일일 출금 한도', 'desc': '표준 인증: $500,000/day, 상향 한도(Enhanced): $10,000,000 이상/day', 'level': 'info', 'condition': None, 'source': 'Kraken Support (https://support.kraken.com/articles/360001449826)'},
        ],
        'coinbase': [
            {'label': 'KYC 인증 필수', 'desc': '신분 인증 및 거주지 인증 완료 필요합니다.', 'level': 'required', 'condition': None, 'source': 'Coinbase Terms of Service / FinCEN 규정'},
            {'label': '한국 법정화폐 서비스 미제공', 'desc': 'Coinbase는 한국 거주자에게 법정화폐 입출금 서비스를 제공하지 않습니다. 크립토 간 거래는 제한적으로 가능합니다.', 'level': 'required', 'condition': None, 'source': 'Coinbase 지역 서비스 정책'},
            {'label': '일일 출금 한도', 'desc': '계정 등급에 따라 한도 상이', 'level': 'info', 'condition': None, 'source': 'Coinbase Help Center'},
        ],
        'gate': [
            {'label': 'KYC 인증 필수', 'desc': '신분증 인증이 필요합니다. KYC 미완료 시 출금 불가.', 'level': 'required', 'condition': None, 'source': 'Gate.io Terms of Service / FATF 권고안'},
            {'label': '한국 거주자 이용 제한 가능', 'desc': 'Gate 공식 제한 지역 목록에 한국이 포함되어 있습니다(2024-11-22 게시). 한국 거주자 이용이 제한될 수 있습니다. VerifyVASP 참여 여부는 확인 필요.', 'level': 'info', 'condition': None, 'source': 'Gate 공식 — Restricted Locations (https://www.gate.com/help/guide/faq/40959/restricted-locations)'},
            {'label': '신규 주소 24시간 지연 (확인 필요)', 'desc': '새로 추가한 출금 주소의 지연 시간은 공식 근거를 찾지 못했습니다. (확인 필요)', 'level': 'conditional', 'condition': '신규 주소 등록 시', 'source': '공식 근거 확인 필요'},
            {'label': '일일 출금 한도', 'desc': 'KYC Lv1: $2,000,000/day, Lv2: $5,000,000/day', 'level': 'info', 'condition': None, 'source': 'Gate.io Help Center — Withdrawal Limits'},
        ],
    },
    'onchain': [
        {'label': '주소 오입력 시 복구 불가', 'desc': 'Bitcoin 블록체인 트랜잭션은 한번 전송되면 취소하거나 되돌릴 수 없습니다. 반드시 주소를 확인하세요.', 'level': 'required', 'condition': None, 'source': 'Bitcoin 프로토콜 (블록체인 불변성)'},
        {'label': '네트워크 수수료(Network Fee) 발생', 'desc': '네트워크 혼잡도에 따라 네트워크 수수료가 변동됩니다. 혼잡 시 수수료가 높아질 수 있습니다.', 'level': 'info', 'condition': None, 'source': 'Bitcoin 블록체인 프로토콜'},
        {'label': '입금 확인 시간 소요', 'desc': '1 블록 확인에 약 10분, 거래소 입금 반영까지 1~6 블록(10분~1시간) 소요됩니다.', 'level': 'info', 'condition': None, 'source': 'Bitcoin 프로토콜 (평균 블록 생성 10분)'},
    ],
}


# ── helpers ───────────────────────────────────────────────────────────────────

def _check_password(x_admin_password: str = Header(..., alias='X-Admin-Password')) -> None:
    if x_admin_password != ADMIN_PASSWORD:
        raise HTTPException(status_code=401, detail='관리자 비밀번호가 틀렸습니다')


def _get_or_create_registry(db: Session) -> AdminConfig:
    row = db.query(AdminConfig).filter(AdminConfig.key == REGISTRY_KEY).first()
    if row is None:
        row = AdminConfig(
            key=REGISTRY_KEY,
            value_json=json.dumps(DEFAULT_REGISTRY, ensure_ascii=False),
            updated_source='default',
        )
        db.add(row)
        db.commit()
        db.refresh(row)
    return row


# ── endpoints ─────────────────────────────────────────────────────────────────

@router.get('/registry')
def get_registry(db: Session = Depends(get_db)) -> dict:
    """게이트맨 레지스트리 조회 (공개)."""
    row = _get_or_create_registry(db)
    return {
        'data': json.loads(row.value_json),
        'updated_at': _iso_utc(row.updated_at),
        'updated_source': row.updated_source,
    }


@router.put('/registry')
def update_registry(
    body: dict,
    db: Session = Depends(get_db),
    _: None = Depends(_check_password),
) -> dict:
    """게이트맨 레지스트리 업데이트 (관리자 전용)."""
    row = _get_or_create_registry(db)
    row.value_json = json.dumps(body, ensure_ascii=False)
    row.updated_at = datetime.now(timezone.utc)
    row.updated_source = 'manual'
    db.commit()
    return {'ok': True, 'updated_at': _iso_utc(row.updated_at)}


@router.post('/registry/refresh')
def refresh_registry(
    db: Session = Depends(get_db),
    _: None = Depends(_check_password),
) -> dict:
    """크롤링 실행 후 레지스트리를 기본값으로 초기화."""
    try:
        run = CrawlService(db).run_full_crawl(trigger='admin_refresh')
    except Exception as exc:
        logger.error('Admin refresh crawl failed: %s', exc)
        raise HTTPException(status_code=500, detail=f'크롤링 실패: {exc}') from exc

    row = _get_or_create_registry(db)
    row.value_json = json.dumps(DEFAULT_REGISTRY, ensure_ascii=False)
    row.updated_at = datetime.now(timezone.utc)
    row.updated_source = 'crawl'
    db.commit()

    return {
        'ok': True,
        'crawl_id': run.id,
        'crawl_status': run.status,
        'updated_at': _iso_utc(row.updated_at),
    }


@router.post('/carf/seed')
def reseed_carf(
    _: None = Depends(_check_password),
) -> dict:
    """CARF 거래소 정보 시드 재실행 (관리자 전용)."""
    try:
        seed_carf_exchanges()
    except Exception as exc:
        logger.error('CARF seed failed: %s', exc)
        raise HTTPException(status_code=500, detail=f'시드 실패: {exc}') from exc
    return {'ok': True}


@router.get('/notices')
def get_notices(limit: int = 50, db: Session = Depends(get_db)) -> dict:
    """최신 공지사항 조회 (관리자 전용)."""
    rows = (
        db.query(ExchangeNotice)
        .order_by(ExchangeNotice.noticed_at.desc())
        .limit(min(limit, 200))
        .all()
    )
    return {
        'items': [
            {
                'id': r.id,
                'exchange': r.exchange,
                'title': r.title,
                'url': r.url,
                'published_at': _iso_utc(r.published_at),
                'noticed_at': _iso_utc(r.noticed_at),
            }
            for r in rows
        ]
    }
