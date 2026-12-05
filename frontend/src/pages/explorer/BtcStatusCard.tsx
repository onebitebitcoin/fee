// 첫 화면 '지금 비트코인 상황' 한 줄 카드. 평소에는 핵심 한 줄만 보이고, 누르면 그림 지표가 펼쳐진다.
// 한 줄은 서버 호스트 타이머가 claude -p 로 6시간마다 쓴다(없거나 하루 지나면 서버 템플릿 한 줄).
// 펼친 영역은 글 대신 그림으로 읽게 한다: 최고 종가 대비 가격 수준 막대, 가격 수준 5칸, 가격과 50일 평균 차트.
import { useEffect, useState } from 'react';
import { ArrowsLeftRight, CaretDown, TrendDown, TrendUp } from '@phosphor-icons/react';
import { api } from '../../lib/api';
import type { BtcStatusFacts, BtcStatusResponse } from '../../types';
import { bottomRange, CHART_PERIODS, chartEndYs, chartPaths, priceLevelPos, fmtShortDate, sliceChart, summaryOf, trendTone, usd, ZONE_LABELS, ZONE_RANGES, zoneTone } from './btcStatus';

const REFRESH_MS = 5 * 60 * 1000;
const ZONE_BG = ['bg-acc-green', 'bg-acc-green', 'bg-label-tertiary', 'bg-acc-orange', 'bg-acc-red'];

export function BtcStatusCard() {
  const [data, setData] = useState<BtcStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () => api.getBtcStatus()
      .then(d => { if (alive) { setData(d); setError(null); } })
      .catch((e: Error) => { if (alive) setError(e.message); });
    load();
    const id = setInterval(load, REFRESH_MS);
    return () => { alive = false; clearInterval(id); };
  }, []);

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

/** 가격 수준 막대. 오른쪽 끝이 최고 종가이고, 왼쪽부터 지금 가격이 최고 종가의 몇 % 인지만큼 채운다.
 *  점선 구간은 과거 약세장 바닥 범위이고, 그 아래에 연도와 하락률을 적는다. */
function Drawdown({ phase }: { phase: BtcStatusFacts['phase'] }) {
  const band = bottomRange(phase.past_bottoms.map(b => b.drawdown_pct));
  const level = priceLevelPos(phase.drawdown_pct);
  const bottoms = [...phase.past_bottoms].sort((x, y) => x.drawdown_pct - y.drawdown_pct);
  return (
    <div>
      <Label name="최고 종가 대비" value={`${phase.drawdown_pct.toFixed(0)}%`} />
      <div className="relative h-2 rounded-full bg-fill-primary">
        <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${level}%`, background: 'var(--label-quaternary)' }} />
        {band && (
          <span className="absolute -inset-y-1 rounded border border-dashed border-label-secondary"
            style={{ left: `${priceLevelPos(band.lo)}%`, width: `${priceLevelPos(band.hi) - priceLevelPos(band.lo)}%` }} />
        )}
        <span className="absolute top-1/2 w-3 h-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-acc-red ring-2 ring-sys-card"
          style={{ left: `${level}%` }} />
      </div>
      <div className="flex justify-between mt-1 text-[9px] text-label-quaternary num">
        <span>0</span><span>최고 종가</span>
      </div>
      {band && (
        <p className="text-[9px] text-label-tertiary num whitespace-nowrap" style={{ paddingLeft: `${priceLevelPos(band.lo)}%` }}>
          바닥 {bottoms.map(b => `'${b.date.slice(2, 4)} ${b.drawdown_pct.toFixed(0)}%`).join(' · ')}
        </p>
      )}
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

/** 라벨이 차트 위아래 밖(아래 설명 줄)으로 넘치지 않게 12~88% 안에 둔다. */
const labelTop = (y: number) => Math.min(88, Math.max(12, y * 100));

/** 가격(실선)과 50일 평균(점선). 가격이 점선 위로 올라서면 상승 추세로 바뀐다. 기간은 6개월·1년·4년. */
function TrendChart({ facts }: { facts: BtcStatusFacts }) {
  const [days, setDays] = useState<number>(CHART_PERIODS[0].days);
  const W = 300, H = 64;
  const view = sliceChart(facts.chart, days);
  const { price, sma } = chartPaths(view.closes, view.sma50, W, H);
  const ends = chartEndYs(view.closes, view.sma50);
  const color = facts.trend.state > 0 ? 'rgb(var(--acc-green))' : facts.trend.state < 0 ? 'rgb(var(--acc-red))' : 'rgb(var(--acc-orange))';
  const pct = facts.trend.vs_sma50_pct;
  return (
    <div>
      <Label name="추세" value={`${facts.trend.label} ${pct > 0 ? '+' : ''}${pct.toFixed(0)}%`} tone={trendTone(facts.trend.state)} />
      <div className="flex gap-1 mb-1">
        {CHART_PERIODS.map(p => (
          <button key={p.days} onClick={() => setDays(p.days)}
            className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${days === p.days ? 'bg-fill-primary text-label-primary' : 'text-label-tertiary'}`}>
            {p.label}
          </button>
        ))}
      </div>
      <div className="flex gap-1.5">
        <svg viewBox={`0 0 ${W} ${H}`} className="flex-1 min-w-0 h-16" preserveAspectRatio="none" role="img" aria-label="가격과 50일 평균">
          <path d={sma} fill="none" stroke="var(--label-tertiary)" strokeWidth="1.5" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
          <path d={price} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {/* 선 끝 값: 지금 가격과 추세선(50일 평균)을 나란히 비교하게 한다 */}
        <div className="relative w-14 h-16 flex-shrink-0 text-[10px] num font-semibold">
          <span className="absolute left-0 -translate-y-1/2 whitespace-nowrap" style={{ top: `${labelTop(ends.price)}%`, color }}>{usd(facts.price)}</span>
          {ends.sma !== null && (
            <span className="absolute left-0 -translate-y-1/2 whitespace-nowrap text-label-tertiary" style={{ top: `${labelTop(ends.sma)}%` }}>
              {usd(facts.trend.sma50)}
            </span>
          )}
        </div>
      </div>
      <div className="flex justify-between text-[9px] text-label-quaternary num">
        <span>{view.dates[0] ? fmtShortDate(view.dates[0]) : ''}부터</span><span>실선 가격 · 점선 추세선(50일 평균)</span>
      </div>
    </div>
  );
}
