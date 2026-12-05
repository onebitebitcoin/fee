import { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { CircleNotch, MagnifyingGlass, ArrowsCounterClockwise, CaretDown, ArrowSquareOut } from '@phosphor-icons/react';
import { SPRING_FAST, fmtKst } from '../constants';
import { ExFavicon } from '../ui';
import { fmtEx } from '../../../lib/exchangeNames';
import { useExplorer } from '../ExplorerContext';
import { BtcStatusCard, BtcStatusFootnote } from '../BtcStatusCard';
import { BtcTrendSection } from '../BtcTrendSection';
import { NewsKeywordsCard } from '../NewsKeywordsCard';
import { PopularPathsCard } from '../PopularPathsCard';
import { api } from '../../../lib/api';
import {
  filterDisabledWithdrawals,
  formatDisabledDuration,
  formatSuspensionReason,
  resolveDisabledNoticeLink,
  DISABLED_PREVIEW_COUNT,
  sortLatestDisabledFirst,
} from '../disabledNetworks';
import type { AccessStats, BtcStatusResponse, NetworkChange, PathMode, WithdrawalRow } from '../../../types';

// 탐색 방향 — 첫 화면 세그먼트의 표시 순서이자 단일 기준
const MODE_OPTIONS: { value: PathMode; label: string }[] = [
  { value: 'buy',  label: '살 때' },
  { value: 'sell', label: '팔 때' },
];

const EXCHANGES = [
  'upbit', 'bithumb', 'coinone', 'korbit', 'gopax',
  'binance', 'okx', 'bybit', 'bitget', 'kraken', 'coinbase', 'gate',
];

function ExchangeMarquee() {
  const items = [...EXCHANGES, ...EXCHANGES]; // 두 번 반복 → 끊김 없는 루프
  return (
    <div className="overflow-hidden -mx-4 relative">
      {/* 좌우 fade */}
      <div className="absolute left-0 top-0 bottom-0 w-10 z-10 pointer-events-none"
        style={{ background: 'linear-gradient(to right, var(--color-bg-primary), transparent)' }} />
      <div className="absolute right-0 top-0 bottom-0 w-10 z-10 pointer-events-none"
        style={{ background: 'linear-gradient(to left, var(--color-bg-primary), transparent)' }} />
      <div className="marquee-track py-1">
        {items.map((id, i) => (
          <div key={i} className="flex items-center gap-2 px-3 py-1.5">
            <ExFavicon id={id} size={20} />
            <span className="text-[11px] font-medium text-label-tertiary whitespace-nowrap">{fmtEx(id)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function InputStep() {
  const [stats, setStats] = useState<AccessStats | null>(null);
  const [btcStatus, setBtcStatus] = useState<BtcStatusResponse | null>(null);
  const [networkChanges, setNetworkChanges] = useState<NetworkChange[]>([]);
  const [disabledNetworks, setDisabledNetworks] = useState<WithdrawalRow[]>([]);
  const [refreshingDisabled, setRefreshingDisabled] = useState(false);
  const [kimpDetailOpen, setKimpDetailOpen] = useState(false);
  const [disabledExpanded, setDisabledExpanded] = useState(false);
  // 중단 경과 시간 문구를 살아 있게 유지하려면 기준 시각이 흘러가야 한다 (1분 간격).
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    const timer = setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    api.getAccessCount().then(setStats).catch(() => {});
    api.getNetworkChanges().then(r => setNetworkChanges(r.items)).catch(() => {});
    api.getWithdrawalFees()
      .then(r => setDisabledNetworks(filterDisabledWithdrawals(r.items)))
      .catch(() => {});
  }, []);

  function refreshDisabledNetworks() {
    setRefreshingDisabled(true);
    Promise.all([
      api.getWithdrawalFees().then(r => setDisabledNetworks(filterDisabledWithdrawals(r.items))),
      api.getNetworkChanges().then(r => setNetworkChanges(r.items)),
    ]).catch(() => {}).finally(() => setRefreshingDisabled(false));
  }

  // suspended 변경 이력으로 비활성 행 보강 (언제부터 + 관련 공지). key: exchange|coin|network_label
  const suspendedByKey = new Map<string, NetworkChange>();
  const sinceOfDisabled = (row: WithdrawalRow): number | null =>
    row.disabled_since ?? suspendedByKey.get(`${row.exchange}|${row.coin}|${row.network_label}`)?.detected_at ?? null;
  for (const c of networkChanges) {
    if (c.change_type !== 'suspended') continue;
    const k = `${c.exchange}|${c.coin ?? ''}|${c.network ?? ''}`;
    if (!suspendedByKey.has(k)) suspendedByKey.set(k, c);
  }
  const sortedDisabled = sortLatestDisabledFirst(disabledNetworks, sinceOfDisabled);

  const {
    mode, setMode, openAmount,
    allData, btcPrice, btcPriceLoading, usdtPremium,
  } = useExplorer();

  // 비트코인 자체 프리미엄(USDT 환산) — 분해 보조값
  const kimp = btcPrice?.kimchiPremium;
  // 김치 프리미엄(총) — 메인값. 포렉스 실패 시 BTC 자체 값으로 폴백.
  const kimpTotal = btcPrice?.kimchiPremiumTotal ?? null;
  const heroPrem = kimpTotal ?? kimp ?? null;
  const showBreakdown = kimpTotal != null && (kimp != null || usdtPremium != null);
  const premColor = (v: number | null | undefined) =>
    v == null ? 'text-label-tertiary'
      : v > 2 ? 'text-acc-red' : v > 0 ? 'text-acc-brand' : 'text-acc-green';
  const heroColor = premColor(heroPrem);
  const kimpColor = premColor(kimp);
  const usdtColor = usdtPremium == null
    ? 'text-label-tertiary'
    : usdtPremium >= 0 ? 'text-acc-red' : 'text-acc-green';
  const fmtPct = (v: number | null | undefined) =>
    v != null ? `${v >= 0 ? '+' : ''}${v.toFixed(2)}%` : '—';

  // 김치 프리미엄 구성 비중 (절대값 기준 — 부호 무관 기여도)
  const btcMag = Math.abs(kimp ?? 0);
  const fxMag = Math.abs(usdtPremium ?? 0);
  const magSum = btcMag + fxMag;
  const btcShare = magSum > 0 ? (btcMag / magSum) * 100 : 0;
  const fxShare = magSum > 0 ? (fxMag / magSum) * 100 : 0;

  return (
    <>
              {/* 지원 거래소 마퀴 */}
              <ExchangeMarquee />

              {/* BTC 시세 + 프리미엄 패널 로딩 (최초 kimp/live fetch 대기) */}
              {!btcPrice && btcPriceLoading && (
                <div className="ios-card rounded-2xl px-4 py-5">
                  <div className="flex flex-col items-center justify-center gap-2.5">
                    <motion.div
                      animate={{ rotate: 360 }}
                      transition={{ repeat: Infinity, duration: 1, ease: 'linear' }}
                    >
                      <CircleNotch className="w-5 h-5 text-acc-brand" weight="bold" />
                    </motion.div>
                    <p className="text-[11px] text-label-tertiary">실시간 시세·김치 프리미엄 불러오는 중…</p>
                  </div>
                </div>
              )}

              {/* BTC 시세 + 프리미엄 패널 */}
              {btcPrice && (
                <>
                  <div className="ios-card rounded-2xl px-4 py-3 grid grid-cols-2 gap-x-2 gap-y-2.5">
                    <div className="text-center">
                      <p className="text-[10px] text-label-tertiary mb-0.5">Binance</p>
                      <p className="text-[13px] font-bold text-label-primary num">
                        ${btcPrice.usd.toLocaleString('en-US', { maximumFractionDigits: 0 })}
                      </p>
                    </div>
                    <div className="text-center">
                      <p className="text-[10px] text-label-tertiary mb-0.5">Upbit</p>
                      <p className="text-[13px] font-bold text-label-primary num">
                        ₩{(btcPrice.upbitKrw ?? btcPrice.krw).toLocaleString('ko-KR')}
                      </p>
                    </div>
                    <div className="col-span-2 h-px bg-separator" />
                    {/* 김치 프리미엄: 총합 대표 + 분해 보조 */}
                    <div className="col-span-2 text-center">
                      <p className="text-[10px] text-label-tertiary mb-0.5">비트코인 김치 프리미엄</p>
                      <p className={`text-[22px] font-bold num leading-none ${heroColor}`}>
                        {fmtPct(heroPrem)}
                      </p>
                      {showBreakdown && (
                        <div className="flex items-center justify-center gap-3 mt-1.5">
                          <span className="text-[10px] text-label-tertiary">
                            BTC 자체 <span className={`font-semibold num ${kimpColor}`}>{fmtPct(kimp)}</span>
                          </span>
                          <span className="text-label-quaternary text-[10px]">·</span>
                          <span className="text-[10px] text-label-tertiary">
                            원달러(테더) <span className={`font-semibold num ${usdtColor}`}>{fmtPct(usdtPremium)}</span>
                          </span>
                        </div>
                      )}
                      {/* 자세히 토글 */}
                      {showBreakdown && magSum > 0 && (
                        <button
                          onClick={() => setKimpDetailOpen(o => !o)}
                          className="inline-flex items-center gap-0.5 mt-1.5 text-[10px] font-medium text-acc-brand hover:opacity-80 transition-opacity"
                        >
                          김치 프리미엄 자세히
                          <CaretDown className={`w-2.5 h-2.5 transition-transform ${kimpDetailOpen ? 'rotate-180' : ''}`} weight="bold" />
                        </button>
                      )}
                      {/* 구성 비중 progress bar */}
                      {showBreakdown && magSum > 0 && kimpDetailOpen && (
                        <div className="mt-2.5 text-left">
                          <p className="text-[10px] text-label-tertiary mb-1.5">
                            김치 프리미엄은 두 가지 요인으로 구성됩니다
                          </p>
                          {/* 스택 막대 */}
                          <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-fill-tertiary">
                            <div className="h-full bg-acc-brand" style={{ width: `${btcShare}%` }} />
                            <div className="h-full bg-acc-blue" style={{ width: `${fxShare}%` }} />
                          </div>
                          {/* 범례 */}
                          <div className="mt-2 space-y-1">
                            <div className="flex items-center gap-1.5 text-[10px]">
                              <span className="w-2 h-2 rounded-full bg-acc-brand flex-shrink-0" />
                              <span className="text-label-secondary">거래소 BTC 가격차</span>
                              <span className="font-semibold text-label-primary num ml-auto">{btcShare.toFixed(0)}%</span>
                              <span className={`num ${kimpColor}`}>{fmtPct(kimp)}</span>
                            </div>
                            <div className="flex items-center gap-1.5 text-[10px]">
                              <span className="w-2 h-2 rounded-full bg-acc-blue flex-shrink-0" />
                              <span className="text-label-secondary">원달러 환율차 (테더)</span>
                              <span className="font-semibold text-label-primary num ml-auto">{fxShare.toFixed(0)}%</span>
                              <span className={`num ${usdtColor}`}>{fmtPct(usdtPremium)}</span>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                    {/* 24시간 가격 추이 */}
                    <BtcTrendSection />
                  </div>
                </>
              )}

              {/* 지금 비트코인 상황: 국면·가격 수준·추세·과거 비교 + LLM 해설 */}
              <BtcStatusCard onData={setBtcStatus} />

              {/* 비트코인 뉴스 키워드 (my-news 집계) */}
              <NewsKeywordsCard />

              {/* 가장 저렴한 경로 TOP 5 — 위에 방향(살 때/팔 때), 아래에 경로 찾기 버튼. 금액은 다음 화면(AmountStep)에서 받는다 */}
              <PopularPathsCard
                mode={mode}
                top={
                  <div className="seg-ctrl grid grid-cols-2 mb-3">
                    {MODE_OPTIONS.map(({ value, label }) => (
                      <motion.button
                        key={value}
                        onClick={() => setMode(value)}
                        className={`relative py-2 text-sm font-bold rounded-[8px] transition-colors ${
                          mode === value ? 'text-label-primary' : 'text-label-tertiary'
                        }`}
                      >
                        {mode === value && (
                          <motion.div
                            layoutId="mode-seg-active"
                            className="absolute inset-0 bg-sys-card rounded-[8px] shadow-card"
                            transition={SPRING_FAST}
                          />
                        )}
                        <span className="relative z-10">{label}</span>
                      </motion.button>
                    ))}
                  </div>
                }
                bottom={
                  <div className="flex gap-2 mt-3">
                    <motion.button
                      onClick={() => openAmount('recommendation')}
                      whileTap={{ scale: 0.975 }}
                      transition={SPRING_FAST}
                      className="flex-1 py-3 rounded-2xl font-bold text-sm bg-acc-brand text-white shadow-glow-brand flex items-center justify-center gap-2"
                    >
                      <MagnifyingGlass className="w-4 h-4" />
                      추천 경로
                    </motion.button>
                    <motion.button
                      onClick={() => openAmount('wizard')}
                      whileTap={{ scale: 0.975 }}
                      transition={SPRING_FAST}
                      className="flex-1 py-3 rounded-2xl font-bold text-sm border border-acc-brand text-acc-brand hover:bg-acc-brand/10"
                    >
                      내 경로 찾기
                    </motion.button>
                  </div>
                }
              />

              {/* 네트워크 비활성 목록 (출금 중단된 BTC/USDT 네트워크) */}
              {disabledNetworks.length > 0 && (
                <div className="ios-card rounded-2xl px-4 py-3">
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-[10px] font-semibold text-label-quaternary uppercase tracking-wider">네트워크 비활성 목록</p>
                    <button
                      onClick={refreshDisabledNetworks}
                      disabled={refreshingDisabled}
                      className="p-1 rounded-lg hover:bg-fill-primary text-label-quaternary hover:text-label-secondary transition-colors disabled:opacity-40"
                    >
                      <ArrowsCounterClockwise
                        className={`w-3 h-3 ${refreshingDisabled ? 'animate-spin' : ''}`}
                      />
                    </button>
                  </div>
                  <div className="space-y-2">
                    {(disabledExpanded ? sortedDisabled : sortedDisabled.slice(0, DISABLED_PREVIEW_COUNT)).map((row, i) => {
                      const change = suspendedByKey.get(`${row.exchange}|${row.coin}|${row.network_label}`);
                      // 공지는 행에 직접 붙은 것(창 제한 없음)이 우선, 없으면 최근 변경 이력에서 보완.
                      const notice = row.related_notices?.find(n => n.url)
                        ?? change?.related_notices?.find(n => n.url);
                      // 사유 문구 자체를 그 사유를 설명하는 공지 링크로 만든다.
                      const noticeLink = resolveDisabledNoticeLink(
                        formatSuspensionReason(row.suspension_reason),
                        notice,
                      );
                      // 백엔드가 전체 이력을 역추적한 disabled_since 가 우선.
                      // 없을 때만 최근 24시간 변경 이력(detected_at)으로 보완한다.
                      const since = row.disabled_since ?? change?.detected_at ?? null;
                      const sinceExact = row.disabled_since != null
                        ? row.disabled_since_exact !== false
                        : true;
                      const duration = formatDisabledDuration(since, nowSec, { exact: sinceExact });
                      return (
                        <div key={i} className="flex items-start gap-1.5">
                          <span className="flex-shrink-0 w-1.5 h-1.5 rounded-full bg-acc-red mt-1.5" />
                          <span className="flex-shrink-0 mt-0.5"><ExFavicon id={row.exchange} size={12} /></span>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] text-label-secondary">{fmtEx(row.exchange)}</span>
                              <span className="text-[11px] text-label-tertiary">{row.coin}</span>
                              <span className="text-[10px] text-label-quaternary truncate">{row.network_label}</span>
                              <span className="text-[11px] font-semibold text-acc-red ml-auto flex-shrink-0">출금 중단</span>
                            </div>
                            {(since || noticeLink) && (
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                                {duration && (
                                  <span className="text-[10px] font-semibold text-label-secondary">{duration}</span>
                                )}
                                {since && (
                                  <span className="text-[10px] text-label-quaternary">{fmtKst(since)}부터</span>
                                )}
                                {noticeLink && (noticeLink.url ? (
                                  <a
                                    href={noticeLink.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-0.5 text-[10px] text-acc-blue hover:underline"
                                    title={noticeLink.title ?? undefined}
                                  >
                                    {noticeLink.label} <ArrowSquareOut className="w-2.5 h-2.5" />
                                  </a>
                                ) : (
                                  <span className="text-[10px] text-label-tertiary">{noticeLink.label}</span>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {sortedDisabled.length > DISABLED_PREVIEW_COUNT && (
                    <button
                      onClick={() => setDisabledExpanded(o => !o)}
                      aria-expanded={disabledExpanded}
                      className="inline-flex items-center gap-0.5 mt-2 text-[10px] font-medium text-acc-brand hover:opacity-80 transition-opacity"
                    >
                      {disabledExpanded ? '접기' : `더보기 (${sortedDisabled.length - DISABLED_PREVIEW_COUNT}개)`}
                      <CaretDown className={`w-2.5 h-2.5 transition-transform ${disabledExpanded ? 'rotate-180' : ''}`} weight="bold" />
                    </button>
                  )}
                </div>
              )}

              {allData?.latestRunAt && (
                <p className="text-center text-[11px] text-label-tertiary">
                  데이터 기준: {fmtKst(allData.latestRunAt)} KST
                </p>
              )}
              {/* 비트코인 상황 카드의 업데이트 시각·출처·투자 권유 아님 — 카드를 간결하게 두려고 맨 아래로 뺐다 */}
              {btcStatus && <BtcStatusFootnote data={btcStatus} />}

              {/* 방문자 수 — 화면 맨 아래에 작게 둔다 */}
              {stats && (
                <p className="text-center text-[10px] text-label-quaternary num">
                  오늘 {stats.visitors_today.toLocaleString('ko-KR')}회 · 누적 {stats.visitors_total.toLocaleString('ko-KR')}회
                </p>
              )}
    </>
  );
}
