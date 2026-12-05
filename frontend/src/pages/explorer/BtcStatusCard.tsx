// 첫 화면 '지금 비트코인 상황' 한 줄 카드. 평소에는 핵심 한 줄만 보이고, 누르면 그림 지표가 펼쳐진다.
// 한 줄은 서버 호스트 타이머가 claude -p 로 6시간마다 쓴다(없거나 하루 지나면 서버 템플릿 한 줄).
// 출처·업데이트 시각·투자 권유 아님 문구는 첫 화면 맨 아래(BtcStatusFootnote)로 뺐다.
// 펼친 영역은 글 대신 그림으로 읽게 한다: 하락률 막대, 가격 수준 5칸, 최근 6개월 가격과 50일 평균 차트, 과거 비교 숫자 두 개.
import { useEffect, useState } from 'react';
import { ArrowsLeftRight, CaretDown, TrendDown, TrendUp } from '@phosphor-icons/react';
import { api } from '../../lib/api';
import type { BtcStatusFacts, BtcStatusResponse } from '../../types';
import { chartPaths, drawdownPos, fmtKstDateTime, summaryOf, trendTone, usd, ZONE_LABELS, ZONE_RANGES, zoneTone } from './btcStatus';

const REFRESH_MS = 5 * 60 * 1000;
const ZONE_BG = ['bg-acc-green', 'bg-acc-green', 'bg-label-tertiary', 'bg-acc-orange', 'bg-acc-red'];

interface BtcStatusCardProps {
  /** 받은 데이터를 부모에게도 알린다. 첫 화면 맨 아래 출처·업데이트 시각 줄이 쓴다 */
  onData?: (d: BtcStatusResponse) => void;
}

export function BtcStatusCard({ onData }: BtcStatusCardProps) {
  const [data, setData] = useState<BtcStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () => api.getBtcStatus()
      .then(d => { if (alive) { setData(d); setError(null); onData?.(d); } })
      .catch((e: Error) => { if (alive) setError(e.message); });
    load();
    const id = setInterval(load, REFRESH_MS);
    return () => { alive = false; clearInterval(id); };
  }, [onData]);

  if (!data) {
    return (
      <div className="ios-card rounded-2xl px-4 py-3">
        <p className={`text-[11px] text-center ${error ? 'text-acc-red' : 'text-label-tertiary'}`}>
          {error ? `비트코인 상황을 불러오지 못했습니다: ${error}` : '비트코인 상황 불러오는 중…'}
        </p>
      </div>
    );
  }

  const { facts } = data;
  const TrendIcon = facts.trend.state > 0 ? TrendUp : facts.trend.state < 0 ? TrendDown : ArrowsLeftRight;

  return (
    <div className="ios-card rounded-2xl px-4 py-3">
      <p className="text-[12px] font-bold text-label-primary mb-2">지금 비트코인은 싼 편? 비싼 편?</p>
      <button
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        className="w-full flex items-center gap-2 min-h-9 py-2 px-3 rounded-xl bg-fill-tertiary text-left"
      >
        <TrendIcon className={`w-4 h-4 flex-shrink-0 ${trendTone(facts.trend.state)}`} weight="bold" />
        {/* 잘라서 보이면 의미가 없으므로 길면 줄을 바꿔 전부 보여 준다 */}
        <span className="text-[13px] font-semibold text-label-primary flex-1 leading-snug">{summaryOf(data).headline}</span>
        <span className="flex items-center gap-0.5 text-[10px] font-medium text-acc-brand flex-shrink-0">
          {open ? '접기' : '자세히'}
          <CaretDown className={`w-2.5 h-2.5 transition-transform ${open ? 'rotate-180' : ''}`} weight="bold" />
        </span>
      </button>

      {open && (
        <div className="mt-3 space-y-4">
          <Drawdown phase={facts.phase} />
          <Valuation v={facts.valuation} />
          <TrendChart facts={facts} />
          <Analogs facts={facts} />
        </div>
      )}
    </div>
  );
}

function Label({ name, value, tone = 'text-label-primary', hint }: { name: string; value: string; tone?: string; hint?: string }) {
  return (
    <div className="flex items-baseline justify-between mb-1">
      <span className="text-[10px] text-label-tertiary">{name}</span>
      <span>
        {hint && <span className="text-[10px] text-label-tertiary num mr-1.5">{hint}</span>}
        <span className={`text-[13px] font-bold num ${tone}`}>{value}</span>
      </span>
    </div>
  );
}

/** 0%(최고 종가)~-100% 막대. 점은 지금, 세로 눈금은 과거 약세장 바닥. */
function Drawdown({ phase }: { phase: BtcStatusFacts['phase'] }) {
  return (
    <div>
      <Label name="최고 종가 대비" value={`${phase.drawdown_pct.toFixed(0)}%`} />
      <div className="relative h-2 rounded-full bg-fill-primary">
        <span className="absolute inset-y-0 left-0 rounded-full bg-acc-red/30" style={{ width: `${drawdownPos(phase.drawdown_pct)}%` }} />
        {phase.past_bottoms.map(b => (
          <span key={b.date} title={`${b.date.slice(0, 4)}년 바닥 ${b.drawdown_pct.toFixed(0)}%`}
            className="absolute top-1/2 h-3.5 w-0.5 -translate-y-1/2 rounded bg-label-tertiary" style={{ left: `${drawdownPos(b.drawdown_pct)}%` }} />
        ))}
        <span className="absolute top-1/2 w-3 h-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-acc-red ring-2 ring-sys-card"
          style={{ left: `${drawdownPos(phase.drawdown_pct)}%` }} />
      </div>
      <div className="flex justify-between text-[9px] text-label-quaternary mt-1 num">
        <span>0%</span><span>눈금 = 과거 바닥</span><span>-100%</span>
      </div>
    </div>
  );
}

/** 가격 수준 5칸. 지금 칸만 색을 채운다. */
function Valuation({ v }: { v: BtcStatusFacts['valuation'] }) {
  return (
    <div>
      <Label name="가격 수준" value={v.zone} tone={zoneTone(v.zone_index)} hint={`MVRV ${v.mvrv.toFixed(2)}`} />
      <div className="grid grid-cols-5 gap-1">
        {ZONE_LABELS.map((z, i) => (
          <span key={z} className={`h-2 rounded-full ${i === v.zone_index ? ZONE_BG[i] : 'bg-fill-primary'}`} />
        ))}
      </div>
      <div className="grid grid-cols-5 gap-1 mt-1">
        {ZONE_LABELS.map((z, i) => (
          <span key={z} className={`text-center text-[9px] ${i === v.zone_index ? `font-bold ${zoneTone(i)}` : 'text-label-quaternary'}`}>{z}</span>
        ))}
      </div>
      <div className="grid grid-cols-5 gap-1">
        {ZONE_RANGES.map(r => <span key={r} className="text-center text-[8px] text-label-quaternary num">{r}</span>)}
      </div>
      <p className="text-[9px] text-label-tertiary mt-1 num">
        MVRV = 지금 가격 ÷ 시장 평균 매입단가({usd(v.realized_price)}) · 1 미만이면 평균보다 쌈
      </p>
    </div>
  );
}

/** 최근 6개월 가격(실선)과 50일 평균(점선). 가격이 점선 위로 올라서면 상승 추세로 바뀐다. */
function TrendChart({ facts }: { facts: BtcStatusFacts }) {
  const W = 300, H = 64;
  const { price, sma } = chartPaths(facts.chart.closes, facts.chart.sma50, W, H);
  const color = facts.trend.state > 0 ? 'rgb(var(--acc-green))' : facts.trend.state < 0 ? 'rgb(var(--acc-red))' : 'rgb(var(--acc-orange))';
  const pct = facts.trend.vs_sma50_pct;
  return (
    <div>
      <Label name="추세 · 6개월" value={`${facts.trend.label} ${pct > 0 ? '+' : ''}${pct.toFixed(0)}%`} tone={trendTone(facts.trend.state)} />
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-16" preserveAspectRatio="none" role="img" aria-label="최근 6개월 가격과 50일 평균">
        <path d={sma} fill="none" stroke="var(--label-tertiary)" strokeWidth="1.5" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
        <path d={price} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="flex justify-between text-[9px] text-label-quaternary num">
        <span>실선 가격 {usd(facts.price)}</span><span>점선 50일 평균 {usd(facts.trend.sma50)}</span>
      </div>
    </div>
  );
}

/** 지금과 같은 가격 수준·추세였던 과거 날에 샀다면 1년 동안 어땠는지. */
function Analogs({ facts }: { facts: BtcStatusFacts }) {
  const a = facts.analogs;
  const state = `${facts.valuation.zone} · ${facts.trend.label} 추세`;
  if (!a.days || a.up_pct === undefined || a.worst_dip_pct === undefined || a.median_return_pct === undefined) {
    return <Label name={`과거에 '${state}'였던 때`} value="사례 없음" tone="text-label-tertiary" />;
  }
  return (
    <div>
      <p className="text-[10px] text-label-tertiary">과거에 지금처럼 <span className="font-semibold text-label-secondary">{state}</span>일 때 샀다면</p>
      <p className="text-[9px] text-label-quaternary num">2012년 이후 {a.episodes}번의 시기 · 1년 동안의 결과</p>
      <div className="grid grid-cols-3 gap-2 mt-1.5">
        <Stat value={`${a.up_pct}%`} caption="1년 뒤 이익이었던 경우" tone="text-acc-green" />
        <Stat value={`${a.median_return_pct > 0 ? '+' : ''}${a.median_return_pct}%`} caption="1년 뒤 수익률 (중간값)" tone="text-acc-green" />
        <Stat value={`${a.worst_dip_pct}%`} caption="그 사이 더 떨어진 최대 폭" tone="text-acc-red" />
      </div>
    </div>
  );
}

function Stat({ value, caption, tone }: { value: string; caption: string; tone: string }) {
  return (
    <div>
      <p className={`text-[20px] font-bold leading-none num ${tone}`}>{value}</p>
      <p className="text-[9px] text-label-tertiary mt-1">{caption}</p>
    </div>
  );
}

/** 첫 화면 맨 아래 한 줄: 비트코인 상황 카드의 업데이트 시각·출처·투자 권유 아님. */
export function BtcStatusFootnote({ data }: { data: BtcStatusResponse }) {
  const line = data.note ? `한 줄 요약 ${fmtKstDateTime(data.note.generated_at)}` : '한 줄 요약 자동 판정';
  return (
    <p className="text-center text-[10px] text-label-quaternary num leading-relaxed">
      비트코인 상황 · {line} · 가격 {fmtKstDateTime(data.computed_at)} 기준
      <br />데이터 Coin Metrics(CC BY-NC 4.0), Binance · 과거 기록 정리이며 투자 권유가 아닙니다
    </p>
  );
}
