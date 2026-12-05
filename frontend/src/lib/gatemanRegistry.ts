export type GateLevel = 'required' | 'conditional' | 'info';

export interface GateItem {
  label: string;
  desc: string;
  level: GateLevel;
  condition?: string;
  source?: string;
}

// ── 국내 거래소 ────────────────────────────────────────────────────────────────

const DOMESTIC: Record<string, GateItem[]> = {
  upbit: [
    { label: '출금 주소 사전 등록 필수', desc: 'My Wallet에 출금 주소를 미리 등록해야 합니다.', level: 'required', source: '업비트 고객센터 / 금융정보분석원(FIU) 가이드라인' },
    { label: '본인 명의 지갑만 허용', desc: '타인 명의 거래소 주소 또는 서비스 주소로 출금이 불가합니다.', level: 'required', source: '특정금융정보법 시행령(트래블룰, 가상자산 이전 시 정보제공)' },
    { label: '출금 주소 심사 1~3일 소요', desc: '1:1 문의를 통한 출금 주소 등록 심사에 10시간~3일이 소요될 수 있습니다. 미신고 거래소 주소는 등록 불가합니다.', level: 'conditional', condition: '신규 주소 등록 시', source: '업비트 고객센터 정책' },
    { label: '원화 입금 후 출금 지연', desc: '첫 원화 입금 시 72시간, 이후 각 입금마다 24시간 동안 해당 금액 상당의 가상자산 출금이 제한됩니다. 지연 시간은 거래소별로 다를 수 있습니다.', level: 'conditional', condition: '원화 입금 시', source: '거래소 공통 표준내규(금융위원회, 2026-04-08 개정)' },
    { label: '고액 출금 시 자금 출처 증명', desc: '일정 금액 이상 출금 시 자금 출처 서류 제출이 요구될 수 있습니다.', level: 'conditional', condition: '대규모 출금 시', source: '특금법 제5조의2 (고객 확인 의무)' },
  ],
  bithumb: [
    { label: '출금 주소 사전 등록 필수', desc: '출금 주소를 주소록에 미리 등록해야 합니다. 2025년 4월부터 100만원 미만 출금도 주소 사전 등록이 필요합니다.', level: 'required', source: '빗썸 공지사항 2025.04 / 금융정보분석원 가이드라인' },
    { label: 'KYC 실명 인증 필수', desc: '본인 인증이 완료된 계정에서만 출금 가능합니다.', level: 'required', source: '특금법 제5조의2 (고객 확인 의무)' },
    { label: '원화 입금 후 출금 지연', desc: '원화 입금 후 일정 시간 동안 해당 금액 상당의 가상자산 출금이 제한됩니다. 지연 시간은 거래소별로 다를 수 있습니다.', level: 'conditional', condition: '원화 입금 시', source: '거래소 공통 표준내규(금융위원회, 2026-04-08 개정)' },
    { label: '트래블룰', desc: '100만원 이상 출금 시 수신 지갑 소유자 정보를 입력해야 합니다. 2026-08-11 금융위원회가 모든 금액으로 확대하는 개정안을 의결했습니다(공포 6개월 뒤 시행, 해외 사업자로의 이전은 저위험 사업자에 한해 허용, 1천만원 이상은 금융정보분석원 보고).', level: 'conditional', condition: '100만원 이상 출금 시', source: '특정금융정보법 시행령(트래블룰, 가상자산 이전 시 정보제공) / FATF Recommendation 16 / https://fsc.go.kr/eng/pr010101/87500' },
    { label: '고액 출금 자금 출처 증명', desc: '고액 출금 시 자금 출처 서류 제출이 요구될 수 있습니다.', level: 'conditional', condition: '고액 출금 시', source: '특금법 제5조의2 / 자금세탁방지법' },
  ],
  korbit: [
    { label: '출금 주소 사전 등록 필수', desc: '100만원 이상 개인지갑 출금 시 주소를 미리 등록해야 합니다. 100만원 미만은 자유 출금 가능합니다.', level: 'required', source: '디지털엑스(구 코빗) 고객센터 / 금융정보분석원 가이드라인' },
    { label: 'KYC 실명 인증 필수', desc: '본인 인증 완료 필요합니다.', level: 'required', source: '특금법 제5조의2 (고객 확인 의무)' },
    { label: '원화 입금 후 출금 지연', desc: '신규 고객은 첫 원화 입금 후 72시간, 기존 고객은 각 원화 입금 후 24시간 해당 금액 상당의 가상자산 출금이 제한됩니다. 지연 시간은 거래소별로 다를 수 있습니다.', level: 'conditional', condition: '원화 입금 시', source: '거래소 공통 표준내규(금융위원회, 2026-04-08 개정)' },
    { label: '트래블룰', desc: '100만원 이상 출금 시 수신자 정보 제출이 필요합니다. 2026-08-11 금융위원회가 모든 금액으로 확대하는 개정안을 의결했습니다(공포 6개월 뒤 시행, 해외 사업자로의 이전은 저위험 사업자에 한해 허용, 1천만원 이상은 금융정보분석원 보고).', level: 'conditional', condition: '100만원 이상 출금 시', source: '특정금융정보법 시행령(트래블룰, 가상자산 이전 시 정보제공) / FATF Recommendation 16 / https://fsc.go.kr/eng/pr010101/87500' },
  ],
  coinone: [
    { label: '출금 주소 사전 등록 필수', desc: '안심 주소록에 출금 주소를 등록해야 합니다. 담당자 심사 후 승인되며 수일이 소요될 수 있습니다.', level: 'required', source: '코인원 고객센터 / 금융정보분석원 가이드라인' },
    { label: '최초 원화 입금 후 72시간 출금 금지', desc: '가입 후 첫 원화 입금 시 입금 시점부터 72시간 동안 가상자산 출금이 불가합니다. 이후 매 원화 입금마다 24시간 출금 제한이 적용됩니다. 지연 시간은 거래소별로 다를 수 있습니다.', level: 'conditional', condition: '최초 원화 입금 시', source: '거래소 공통 표준내규(금융위원회, 2026-04-08 개정) / 코인원 72시간 출금지연제' },
    { label: '자금 출처 증명', desc: '고액 출금 시 자금 출처 서류 제출이 필요합니다.', level: 'conditional', condition: '고액 출금 시', source: '특금법 제5조의2 (고객 확인 의무)' },
  ],
  gopax: [
    { label: '출금 주소 사전 등록 필수', desc: '출금 주소를 미리 등록해야 합니다. 관리자 증빙 심사 후 승인됩니다.', level: 'required', source: '고팍스 고객센터 / 금융정보분석원 가이드라인' },
    { label: 'KYC 실명 인증 필수', desc: '본인 인증이 완료된 계정에서만 출금 가능합니다.', level: 'required', source: '특금법 제5조의2 (고객 확인 의무)' },
    { label: '원화 입금 후 출금 지연', desc: '원화 입금 후 일정 시간 동안 해당 금액 상당의 가상자산 출금이 제한됩니다. 지연 시간은 거래소별로 다를 수 있습니다.', level: 'conditional', condition: '원화 입금 시', source: '거래소 공통 표준내규(금융위원회, 2026-04-08 개정)' },
    { label: '트래블룰', desc: '100만원 이상 출금 시 수신자 정보 입력이 필요합니다. 2026-08-11 금융위원회가 모든 금액으로 확대하는 개정안을 의결했습니다(공포 6개월 뒤 시행, 해외 사업자로의 이전은 저위험 사업자에 한해 허용, 1천만원 이상은 금융정보분석원 보고).', level: 'conditional', condition: '100만원 이상 출금 시', source: '특정금융정보법 시행령(트래블룰, 가상자산 이전 시 정보제공) / FATF Recommendation 16 / https://fsc.go.kr/eng/pr010101/87500' },
  ],
};

const DOMESTIC_DEFAULT: GateItem[] = [
  { label: '출금 주소 사전 등록 필수', desc: '출금 주소를 미리 등록해야 합니다.', level: 'required', source: '금융정보분석원(FIU) 가이드라인' },
  { label: 'KYC 실명 인증 필수', desc: '본인 인증 완료 필요합니다.', level: 'required', source: '특금법 제5조의2 (고객 확인 의무)' },
    { label: '원화 입금 후 출금 지연', desc: '원화 입금 후 일정 시간 동안 해당 금액 상당의 가상자산 출금이 제한됩니다. 지연 시간은 거래소별로 다를 수 있습니다.', level: 'conditional', condition: '원화 입금 시', source: '거래소 공통 표준내규(금융위원회, 2026-04-08 개정)' },
  { label: '트래블룰', desc: '100만원 이상 출금 시 수신자 정보 제출이 필요할 수 있습니다. 2026-08-11 금융위원회가 모든 금액으로 확대하는 개정안을 의결했습니다(공포 6개월 뒤 시행, 해외 사업자로의 이전은 저위험 사업자에 한해 허용, 1천만원 이상은 금융정보분석원 보고).', level: 'conditional', condition: '100만원 이상 출금 시', source: '특정금융정보법 시행령(트래블룰, 가상자산 이전 시 정보제공) / FATF Recommendation 16 / https://fsc.go.kr/eng/pr010101/87500' },
];

// ── 해외 거래소 ────────────────────────────────────────────────────────────────

const GLOBAL: Record<string, GateItem[]> = {
  binance: [
    { label: 'KYC 인증 (Level 1 이상)', desc: '신분증 인증이 완료되어야 입출금이 가능합니다. 미인증 시 출금 불가.', level: 'required', source: 'Binance Terms of Service / FATF 권고안' },
    { label: '일일 출금 한도', desc: '미인증: 0.06 BTC/day, 고급 인증(Level 2): 100 BTC/day (2021년 공개 기준, 현재 값은 인증 센터에서 확인)', level: 'info', source: 'Binance Help Center — Updates to Daily Withdrawal Limits (2021년 보도 기준)' },
    { label: '트래블룰', desc: '한국 이용자의 경우 특정 거래소로 출금 시 수신자 정보 입력이 필요합니다. 2026-08-11 금융위원회가 모든 금액으로 확대하는 개정안을 의결했습니다(공포 6개월 뒤 시행, 해외 사업자로의 이전은 저위험 사업자에 한해 허용, 1천만원 이상은 금융정보분석원 보고).', level: 'conditional', condition: '한국 KYC 완료 사용자', source: 'FATF Recommendation 16 / 특정금융정보법 시행령(트래블룰, 가상자산 이전 시 정보제공)' },
  ],
  okx: [
    { label: 'KYC 인증 필수', desc: '개인 신원 인증 완료 필요합니다.', level: 'required', source: 'OKX Terms of Service / FATF 권고안' },
    { label: '일일 출금 한도', desc: '공식 한도는 계정의 인증 등급 화면에서 확인하세요. 도움말 문서마다 값이 달라 수치를 싣지 않습니다. (확인 필요)', level: 'info', source: 'OKX Help Center (공식 한도 확인 필요)' },
    { label: '신규 주소 24시간 지연 (확인 필요)', desc: '새로 등록한 주소의 출금 지연 시간은 공식 근거를 찾지 못했습니다. (확인 필요)', level: 'conditional', condition: '신규 주소 등록 시', source: '공식 근거 확인 필요' },
  ],
  bybit: [
    { label: 'KYC 인증 필수', desc: '거주 국가 및 신분 인증 필요합니다.', level: 'required', source: 'Bybit Terms of Service / FATF 권고안' },
    { label: '신규 주소 출금 잠금 (켰을 때 24시간)', desc: '신규 주소 출금 잠금 기능을 켜면 새 주소로 24시간 동안 출금이 제한됩니다. 또한 비밀번호·이메일·2FA를 변경하면 24시간 동안 출금이 제한됩니다.', level: 'conditional', condition: '신규 주소 출금 잠금 사용 또는 보안 설정 변경 시', source: 'Bybit Help Center — How to Manage Your Withdrawal Address Book (https://www.bybit.com/en/help-center/article/How-to-Manage-Your-Withdrawal-Address-Book)' },
    { label: '일일 출금 한도', desc: 'KYC 미완료: 20,000 USDT/day, Standard KYC: 1,000,000 USDT/day, Advanced KYC: 2,000,000 USDT/day', level: 'info', source: 'Bybit Help Center — Individual KYC FAQ (https://www.bybit.com/en/help-center/article/Individual-KYC-FAQ)' },
  ],
  bitget: [
    { label: 'KYC 인증 필수', desc: '신분증 인증이 필요합니다.', level: 'required', source: 'Bitget Terms of Service / FATF 권고안' },
    { label: '일일 출금 한도', desc: '미인증: $20,000/day (비공식 자료 기준), KYC 완료(VIP0): 3,000,000 USDT/day, 최고 등급 VIP5: 12,000,000 USDT/day', level: 'info', source: 'Bitget — Mandatory KYC and Withdrawal Limit Policy (https://www.bitget.com/support/articles/12560603808893)' },
    { label: '신규 주소 24시간 지연 (확인 필요)', desc: '새로 추가한 주소의 출금 지연 시간은 공식 근거를 찾지 못했습니다. (확인 필요)', level: 'conditional', condition: '신규 주소 등록 시', source: '공식 근거 확인 필요' },
  ],
  kraken: [
    { label: 'KYC 인증 필수 (표준 인증 이상)', desc: '주소 및 신분 증명 완료 필요합니다.', level: 'required', source: 'Kraken — Verification levels and limits / FATF 권고안' },
    { label: '일일 출금 한도', desc: '표준 인증: $500,000/day, 상향 한도(Enhanced): $10,000,000 이상/day', level: 'info', source: 'Kraken Support (https://support.kraken.com/articles/360001449826)' },
  ],
  coinbase: [
    { label: 'KYC 인증 필수', desc: '신분 인증 및 거주지 인증 완료 필요합니다.', level: 'required', source: 'Coinbase Terms of Service / FinCEN 규정' },
    { label: '한국 법정화폐 서비스 미제공', desc: 'Coinbase는 한국 거주자에게 법정화폐 입출금 서비스를 제공하지 않습니다. 크립토 간 거래는 제한적으로 가능합니다.', level: 'required', source: 'Coinbase 지역 서비스 정책' },
    { label: '일일 출금 한도', desc: '계정 등급에 따라 한도 상이', level: 'info', source: 'Coinbase Help Center' },
  ],
  gate: [
    { label: 'KYC 인증 필수', desc: '신분증 인증이 필요합니다. KYC 미완료 시 출금 불가.', level: 'required', source: 'Gate.io Terms of Service / FATF 권고안' },
    { label: '한국 거주자 이용 제한 가능', desc: 'Gate 공식 제한 지역 목록에 한국이 포함되어 있습니다(2024-11-22 게시). 한국 거주자 이용이 제한될 수 있습니다. VerifyVASP 참여 여부는 확인 필요.', level: 'info', source: 'Gate 공식 — Restricted Locations (https://www.gate.com/help/guide/faq/40959/restricted-locations)' },
    { label: '신규 주소 24시간 지연 (확인 필요)', desc: '새로 추가한 출금 주소의 지연 시간은 공식 근거를 찾지 못했습니다. (확인 필요)', level: 'conditional', condition: '신규 주소 등록 시', source: '공식 근거 확인 필요' },
    { label: '일일 출금 한도', desc: 'KYC Lv1: $2,000,000/day, Lv2: $5,000,000/day', level: 'info', source: 'Gate.io Help Center — Withdrawal Limits' },
  ],
};

const GLOBAL_DEFAULT: GateItem[] = [
  { label: 'KYC 인증 필수', desc: '신원 인증이 완료되어야 입출금이 가능합니다.', level: 'required', source: 'FATF 권고안' },
  { label: '일일 출금 한도', desc: 'KYC 등급에 따라 출금 한도가 상이합니다.', level: 'info', source: '각 거래소 Help Center' },
];

// ── 온체인 공통 ────────────────────────────────────────────────────────────────

export const ONCHAIN_GATES: GateItem[] = [
  { label: '주소 오입력 시 복구 불가', desc: 'Bitcoin 블록체인 트랜잭션은 한번 전송되면 취소하거나 되돌릴 수 없습니다. 반드시 주소를 확인하세요.', level: 'required', source: 'Bitcoin 프로토콜 (블록체인 불변성)' },
  { label: '네트워크 수수료(Network Fee) 발생', desc: '네트워크 혼잡도에 따라 네트워크 수수료가 변동됩니다. 혼잡 시 수수료가 높아질 수 있습니다.', level: 'info', source: 'Bitcoin 블록체인 프로토콜' },
  { label: '입금 확인 시간 소요', desc: '1 블록 확인에 약 10분, 거래소 입금 반영까지 1~6 블록(10분~1시간) 소요됩니다.', level: 'info', source: 'Bitcoin 프로토콜 (평균 블록 생성 10분)' },
];

// ── 조회 함수 (정적 기본값 기준) ──────────────────────────────────────────────

export function getDomesticGates(
  exchangeId: string,
  live?: Record<string, GateItem[]>,
): GateItem[] {
  const id = exchangeId.toLowerCase();
  return live?.[id] ?? DOMESTIC[id] ?? DOMESTIC_DEFAULT;
}

export function getGlobalGates(
  exchangeId: string,
  live?: Record<string, GateItem[]>,
): GateItem[] {
  const id = exchangeId.toLowerCase();
  return live?.[id] ?? GLOBAL[id] ?? GLOBAL_DEFAULT;
}

// ── 타입 내보내기 ──────────────────────────────────────────────────────────────

export interface LiveRegistry {
  domestic: Record<string, GateItem[]>;
  global: Record<string, GateItem[]>;
  onchain: GateItem[];
  updated_at: string;
  updated_source: string;
}
