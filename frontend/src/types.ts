export type KycStatus = 'kyc' | 'non_kyc' | 'mixed' | null;
export type PathMode = 'buy' | 'sell';

export type CrawlRun = {
  id: number;
  trigger: string;
  status: string;
  message: string | null;
  usd_krw_rate?: number | null;
  started_at: number | null;
  completed_at: number | null;
};

export type TickerRow = {
  exchange: string;
  pair: string;
  market_type: string;
  currency: string;
  price: number;
  high_24h?: number | null;
  low_24h?: number | null;
  volume_24h_btc?: number | null;
  maker_fee_pct?: number | null;
  taker_fee_pct?: number | null;
  maker_fee_usd?: number | null;
  maker_fee_krw?: number | null;
  taker_fee_usd?: number | null;
  taker_fee_krw?: number | null;
  usd_krw_rate?: number | null;
};

export type WithdrawalRow = {
  exchange: string;
  coin: string;
  source: string;
  source_url?: string | null;
  network_label: string;
  fee?: number | null;
  fee_usd?: number | null;
  fee_krw?: number | null;
  enabled: boolean;
  note?: string | null;
  kyc_status?: KycStatus;
  recorded_at?: number | null;
  /** 출금 중단이 시작된 시각(unix 초). enabled=false 인 행에만 채워진다. */
  disabled_since?: number | null;
  /** true 면 활성→중단 전환을 실제로 관측한 시각, false 면 보존 이력의 시작점(하한값). */
  disabled_since_exact?: boolean;
  /** 거래소 API 가 직접 제공하는 중단 사유 (예: 'System Maintenance'). */
  suspension_reason?: string | null;
  /** 중단 사유 상세 문구. 거래소가 제공하지 않으면 null. */
  suspension_message?: string | null;
  /** 중단을 설명하는 거래소 공지(최신순 최대 3건). */
  related_notices?: NetworkChangeNotice[];
};

export type CrawlErrorRow = {
  exchange?: string | null;
  coin?: string | null;
  stage: string;
  error_message: string;
  created_at?: number | string | null;
};

export type SuspendedNetwork = {
  coin?: string | null;
  network?: string | null;
  status: string;
  reason?: string | null;
  source_url?: string | null;
  detected_at?: string | null;
};

export type NetworkStatusMap = Record<string, {
  status: string;
  suspended_networks: SuspendedNetwork[];
  checked_at?: number | null;
}>;

export type CheapestPathFeeComponent = {
  label: string;
  amount_krw: number;
  rate_pct?: number | null;
  amount_text?: string | null;
  source_url?: string | null;
  is_fixed?: boolean | null;
  // 이 단계에서 옮긴 본체 수량 + 원화 환산 (결과 페이지 단계별 표시용)
  move_amount?: number | null;
  move_coin?: string | null;
  move_amount_krw?: number | null;
  // 출금 컴포넌트의 출금 네트워크 (예: TRC20, Bitcoin, Lightning)
  network?: string | null;
  // 이 수수료에 붙는 조건 안내 (예: 바우처 발급 시 무료) — 있을 때만 배지로 노출
  note?: string | null;
};

/**
 * 입금 관문의 심각도.
 *  blocked  — 지금 수단으로는 입금이 사실상 불가능하다
 *  required — 사전 절차(지갑 등록·인증)를 마쳐야 반영된다
 *  review   — 입금은 되지만 증빙 심사를 거친다
 *  unknown  — 공식 근거를 확보하지 못해 확인이 필요하다
 */
export type DepositGateLevel = 'blocked' | 'required' | 'review' | 'unknown';

/**
 * 국내 거래소가 이 입금을 받아주는지에 걸리는 관문 (팔 때만 채워진다).
 * 수수료에는 드러나지 않지만 경로를 실제로 실행할 수 있는지를 가른다.
 */
export type DepositGate = {
  /** 국내 거래소로 보내는 쪽이 누구인지 — 개인 지갑 / 해외 거래소 / 제3자 스왑 서비스 */
  kind: 'personal_wallet' | 'vasp' | 'third_party';
  level: DepositGateLevel;
  label: string;
  desc: string;
  source?: string | null;
  source_url?: string | null;
};

export type CheapestPathBreakdown = {
  components: CheapestPathFeeComponent[];
  total_fee_krw: number;
};

export type WalletFeeEstimate = {
  source: string;
  source_url: string;
  fee_target: 'medium';
  medium_fee_rate_sat_vb: number;
  fastest_fee_sat_vb?: number | null;
  hour_fee_sat_vb?: number | null;
  economy_fee_sat_vb?: number | null;
  minimum_fee_sat_vb?: number | null;
  address_type: 'p2wpkh';
  utxo_count: number;
  output_count: number;
  estimated_tx_vbytes: number;
  fee_sats: number;
  fee_btc: number;
  fee_krw: number;
};

export type CheapestPathEntry = {
  path_id: string;
  route_variant?: 'btc_direct' | 'btc_via_global' | 'usdt_via_global' | 'lightning_direct' | 'lightning_via_global';
  korean_exchange: string;
  transfer_coin: string;
  network: string;
  /** USDT 경로의 정규화된 네트워크 키(trc20/erc20/aptos 등). 표기가 달라도 같은 체인이면 같은 값. 팔 때만 내려온다. */
  network_key?: string | null;
  domestic_withdrawal_network: string;
  global_exit_mode: 'onchain' | 'lightning';
  global_exit_network: string;
  lightning_exit_provider?: string | null;
  path_type?: 'lightning_exit' | null;
  // 종착지: 개인 온체인 지갑(personal) / 라이트닝 지갑(lightning_wallet, LN 직접출금 종착)
  destination?: 'personal' | 'lightning_wallet';
  swap_service?: string | null;
  btc_received?: number;
  btc_received_usd?: number | null;
  krw_received?: number;
  discarded_krw?: number | null;  // 최소주문 단위로 못 쓰고 남는 잔돈(원, 근사)
  total_fee_krw: number;
  fee_pct: number;
  lightning_swap_fee_krw?: number | null;
  global_withdrawal_fee_krw?: number | null;
  num_withdrawal_txs?: number | null;
  krw_per_tx_limit?: number | null;
  breakdown?: CheapestPathBreakdown | null;
  domestic_kyc_status?: KycStatus;
  global_kyc_status?: KycStatus;
  exit_service_kyc_status?: KycStatus;
  wallet_kyc_status?: KycStatus;
  /** 팔 때: 국내 거래소 입금 관문. 빈 배열이면 확인된 제약이 없다. */
  deposit_gates?: DepositGate[];
  disabled?: boolean;
  disabled_reason?: string | null;
  suspension_message?: string | null;
  notice_url?: string | null;
  notice_published_at?: string | number | null;
  notice_title?: string | null;
  usd_krw_rate?: number | null;
};

/** 첫 화면 '가장 저렴한 경로'. global_exchange 가 null 이면 해외 거래소를 거치지 않는 BTC 직접 경로다. */
export type PopularPathEntry = CheapestPathEntry & { global_exchange: string | null };

export type PopularPathsResponse = {
  mode: PathMode;
  amount_krw: number | null;
  amount_btc: number | null;
  paths: PopularPathEntry[];
  latest_scraping_time: number | null;
};

export type DisabledCheapestPathEntry = {
  korean_exchange: string;
  transfer_coin: string;
  network: string;
  reason?: string | null;
  suspension_message?: string | null;
  notice_url?: string | null;
  notice_published_at?: string | number | null;
  notice_title?: string | null;
};

export type CheapestPathResponse = {
  mode: PathMode;
  amount_krw?: number;
  amount_btc?: number;
  wallet_fee_estimate?: WalletFeeEstimate | null;
  global_exchange: string;
  global_btc_price_usd: number;
  usd_krw_rate: number;
  /** USDT 매수에 실제 사용한 한국 USDT/KRW 환율 (USDT 경로 글로벌 시세 평가 기준) */
  usdt_buy_krw_rate?: number | null;
  total_paths_evaluated: number;
  best_path: CheapestPathEntry | null;
  top5: CheapestPathEntry[];
  all_paths: CheapestPathEntry[];
  disabled_paths: DisabledCheapestPathEntry[];
  available_filters: {
    domestic_withdrawal_networks: string[];
    global_exit_options: Array<{ mode: 'onchain' | 'lightning'; network: string }>;
    lightning_exit_providers: string[];
  };
  maintenance_checked_at?: number | null;
  data_source?: string;
  latest_scraping_time?: number | null;
  last_run?: CrawlRun | null;
  lightning_swap_services?: string[];
  errors?: CrawlErrorRow[];
  /** 수집 실패로 이번 계산에서 빠진 국내 거래소와 그 사유 */
  excluded_korean_exchanges?: ExcludedKoreanExchange[];
  error?: string;
};

export type ExcludedKoreanExchange = {
  exchange: string;
  errors: CrawlErrorRow[];
};

export type AccessStats = {
  visitors_total: number;
  visitors_today: number;
  routes_total: number;
  routes_today: number;
};

export type NetworkChangeNotice = {
  title: string;
  url: string | null;
  published_at: number | null;
};

export type NetworkChange = {
  exchange: string;
  coin: string | null;
  network: string | null;
  change_type: 'suspended' | 'resumed';
  detected_at: number | null;
  related_notices: NetworkChangeNotice[];
};

export type NetworkChangesResponse = {
  items: NetworkChange[];
};

export type LiveKimpResponse = {
  /** 비트코인 자체 프리미엄 % = 한국 BTC(KRW) ÷ (글로벌 BTC(USD) × 업비트 USDT 실거래가) − 1 */
  kimp: Record<string, number>;
  /** 김치 프리미엄(총) % = 한국 BTC(KRW) ÷ (글로벌 BTC × 두나무 포렉스) − 1 = (1+비트코인)(1+테더)−1. 포렉스 없으면 빈 객체. */
  kimchi_premium_total?: Record<string, number>;
  korean_btc_prices: Record<string, number>;
  global_btc_price_krw: number;
  usd_krw_rate: number;
  /** 두나무 원달러 포렉스 환율 (원달러 프리미엄 계산 기준) */
  forex_usd_krw_rate?: number | null;
  /** 원달러(테더) 프리미엄 % = 업비트 USDT ÷ 두나무 포렉스 − 1 */
  usdt_premium?: number | null;
  fetched_at: number;
};

export type ScrapedPageStatus = {
  label: string;
  url: string;
  category: 'network_status' | 'withdrawal' | 'lightning';
  status: 'ok' | 'error';
  last_crawled_at: number | null;
  error_message: string | null;
};

export type ScrapeStatusResponse = {
  last_run: { id: number; status: string; completed_at: number | null } | null;
  items: ScrapedPageStatus[];
};

export type LightningSwapFeeRow = {
  service_name: string;
  fee_pct: number | null;
  fee_fixed_sat: number | null;
  min_amount_sat: number | null;
  max_amount_sat: number | null;
  enabled: boolean;
  source_url: string | null;
  error_message: string | null;
  recorded_at: number | null;
};

export type ExchangeStatusWithdrawalRow = {
  coin: string;
  network_label: string;
  fee?: number | null;
  fee_krw?: number | null;
  fee_pct?: number | null;
  fee_fixed_sat?: number | null;
  min_amount_sat?: number | null;
  max_amount_sat?: number | null;
  min_withdrawal?: number | null;
  max_withdrawal?: number | null;
  enabled: boolean;
  source: string;
  note?: string | null;
  kyc_status?: KycStatus;
};

export type ExchangeStatusNode = {
  exchange: string;
  type: 'exchange' | 'lightning';
  direction?: 'onchain_to_ln' | 'ln_to_onchain' | null;
  withdrawal_rows: ExchangeStatusWithdrawalRow[];
  network_status: {
    status: string;
    suspended_networks: SuspendedNetwork[];
    checked_at?: number | null;
  };
  scrape_status: {
    url: string;
    status: 'ok' | 'error';
    last_crawled_at: number | null;
    error_message: string | null;
  } | null;
  kyc_status?: KycStatus;
  notices: Array<{
    title: string;
    url: string | null;
    published_at: number | null;
  }>;
};

export type ExchangeStatusResponse = {
  exchanges: ExchangeStatusNode[];
  lightning_services: ExchangeStatusNode[];
  latest_notices: ExchangeNoticeItem[];
};

export type ExchangeNoticeItem = {
  exchange: string;
  title: string;
  url: string | null;
  published_at: number | null;
  noticed_at: number | null;
};

export type ExchangeCapabilityRow = {
  exchange: string;
  supports_lightning_deposit: boolean;
  supports_lightning_withdrawal: boolean;
};

// /market/carf-exchanges 실제 응답 (carf_seed.py 기반)
export type CarfExchangeInfo = {
  id: string;
  name: string | null;
  shortName: string | null;
  type: string | null;
  registeredCountry: string | null;
  carfGroup: string | null;
  carfDataCollectionStart: string | null;
  carfFirstExchange: string | null;
  koreaService: string | null;
  koreaBlocked: boolean | null;
  koreaImpact: string | null;
  impactDetail: string | null;
  travelRuleKorea: string | null;
  travelRuleNote: string | null;
  koreaUserJurisdiction: string | null;
  koreaUserJurisdictionNote: string | null;
  mapLocation: unknown;
  sources: string[] | null;
};

// ── 게시판 ──────────────────────────────────────────────────────────────────
export type BoardCategory = 'general' | 'report' | 'notice';

export type BoardPostBrief = {
  id: number;
  category: BoardCategory;
  title: string;
  content_preview: string;
  nickname: string;
  comment_count: number;
  created_at: number | null;
  updated_at: number | null;
};

export type BoardComment = {
  id: number;
  post_id: number;
  nickname: string;
  content: string;
  created_at: number | null;
  updated_at: number | null;
};

export type BoardPostDetail = {
  id: number;
  category: BoardCategory;
  title: string;
  content: string;
  nickname: string;
  created_at: number | null;
  updated_at: number | null;
  comments: BoardComment[];
};

export type BoardListResponse = {
  notices: BoardPostBrief[];
  items: BoardPostBrief[];
  total: number;
  page: number;
  size: number;
};

// ── 첫 화면 시세 카드 보강 (GET /market/btc-24h) ──────────────────────────────
export interface BtcTrendPoint { t: string; close: number }
export interface Btc24hResponse {
  price: { source: string; points: BtcTrendPoint[]; open: number; last: number; high: number; low: number; change_pct: number };
}

// ── 지금 비트코인 상황 (GET /market/btc-status) ─────────────────────────────
export interface BtcStatusFacts {
  price: number;
  phase: {
    ath: number; ath_date: string; drawdown_pct: number; days_since_ath: number;
    past_bottoms: { date: string; drawdown_pct: number }[];
  };
  valuation: {
    mvrv: number; realized_price: number; vs_realized_pct: number; zone_index: number; zone: string; zone_desc: string;
    cheaper_days_pct: number; history_from: string; last_seen_this_low: string | null;
  };
  /** state: 1 상승, -1 하락, 0 혼조 */
  trend: {
    state: 1 | -1 | 0; label: string; sma50: number; vs_sma50_pct: number; momentum_30d_pct: number;
    days_on_this_side: number; above_sma50: boolean;
  };
  analogs: {
    days: number; episodes: number; forward_days?: number; up_pct?: number; median_return_pct?: number;
    median_dip_pct?: number; worst_dip_pct?: number;
  };
  /** 추세 미니 차트: 최근 180일 종가와 그날의 50일 평균(앞부분은 null 일 수 있다) */
  chart: { dates: string[]; closes: number[]; sma50: (number | null)[]; sma200: (number | null)[]; sma1400: (number | null)[] };
}
export interface BtcStatusTexts { headline: string; phase_label: string; phase: string; valuation: string; trend: string; analogs: string }
/** 서버 호스트 타이머가 claude -p 로 쓴 핵심 한 줄. 없거나 24시간 넘게 갱신되지 않으면 null 이고 화면은 템플릿 한 줄을 쓴다. */
export interface BtcStatusNote { headline: string; generated_at: string; model: string | null; source: 'llm' }
export interface BtcStatusResponse {
  facts: BtcStatusFacts;
  texts: BtcStatusTexts;
  note: BtcStatusNote | null;
  computed_at: string;
  history_as_of: string;
  sources: string[];
}

// ── 비트코인 뉴스 키워드 순위 (GET /news/keywords, my-news 내보내기) ─────────
export interface NewsKeywordItem { title: string; title_orig?: string; src: string; url: string; at: string }
export interface NewsKeyword { name: string; count: number; recent: number; items: NewsKeywordItem[] }
export interface NewsKeywordsResponse { generated_at: string; latest_at?: string | null; window_hours?: number; total: number; rank: NewsKeyword[]; stale: boolean }

// ── 비트코인 기상도 (GET /market/btc-weather) ─────────────────────────────
export type WeatherKey = 'clear' | 'partly' | 'cloudy' | 'rain' | 'thunder' | 'storm';
export interface BtcWeatherResponse {
  key: WeatherKey;
  name: string;
  reason: string;
  generated_at: string;
  stale: boolean;
  inputs: WeatherInputs;
  /** 한국 날짜('2026-12-05') → 그날 마지막 판정 날씨(오늘은 현재 날씨와 같다) */
  daily: Record<string, WeatherKey>;
  /** 한국 날짜 → 그날 마지막 판정 시각의 수치. 달력에서 날짜를 누르면 보여 준다 */
  daily_detail: Record<string, WeatherDayDetail>;
  /** 시장 기대감(오른다 %) 매시간 기록, 최근 7일. 판정에는 쓰지 않는다 */
  expect_history?: ExpectPoint[];
}
/** liq_long / liq_short: 그 1시간 OKX 롱(큰 하락)·숏(큰 상승) 청산 금액(백만 달러). 대규모일 때만 있다 */
export interface ExpectPoint { t: string; up: number; liq_long?: number; liq_short?: number }
/** 판정 수치. 값이 없으면 그 항목은 판정에 쓰지 않은 것이다(뉴스 분류 부족, 커뮤니티 파일 오래됨, 지난 날짜). */
export interface WeatherInputs {
  change_24h_pct?: number; change_1h_pct?: number; trend_state?: number;
  news_negative_pct?: number | null; news_negative_count?: number; news_positive_count?: number; news_neutral_count?: number;
  community_volume_ratio?: number | null; community_last_24h?: number; community_avg_7d?: number;
  /** 활성도: 최근 24시간 글 수 ÷ 7일 하루 평균 */
  news_total_24h?: number; news_avg_7d?: number; news_activity_ratio?: number | null;
  /** my-cafe 가 LLM 으로 분류한 최근 24시간 카페 글 분위기 */
  community_negative_count?: number; community_positive_count?: number; community_neutral_count?: number;
  /** 판정에 쓴 부정 비율 = 뉴스·커뮤니티 부정 비율 평균(한쪽만 있으면 그 값) */
  negative_pct?: number | null; community_negative_pct?: number | null;
  /** 시장 기대감: CoinGecko 상승 투표와 바이낸스·바이빗·OKX 롱 계정 비율(롱 = 오른다)의 평균. 판정에는 쓰지 않는다 */
  expect_up_pct?: number; expect_vote_up_pct?: number | null; expect_binance_long_pct?: number | null;
  expect_bybit_long_pct?: number | null; expect_okx_long_pct?: number | null;
  /** 지난 1시간 OKX 롱·숏 강제청산 금액(백만 달러) */
  long_liq_1h_musd?: number; short_liq_1h_musd?: number;
}
export interface WeatherDayDetail extends WeatherInputs {
  key: WeatherKey;
  /** 이 수치를 잰 시각. null 이면 일봉으로 채운 지난 날짜(커뮤니티 수치 없음) */
  at: string | null;
}
