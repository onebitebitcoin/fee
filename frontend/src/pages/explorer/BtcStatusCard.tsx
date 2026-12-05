// 첫 화면 '지금 비트코인 상황' 카드. 과거와 비교한 지금 위치(국면·가격 수준)와 추세, 과거 비슷했던 때의 결과를 보여 준다.
// 판정과 템플릿 문장은 서버가 만들고, 맨 위 해설은 서버 호스트 타이머가 claude -p 로 6시간마다 쓴다.
// 해설이 없거나 하루 넘게 갱신되지 않으면 템플릿 제목만 보여 준다.
import { useEffect, useState, type ReactNode } from 'react';
import { CaretDown } from '@phosphor-icons/react';
import { api } from '../../lib/api';
import type { BtcStatusResponse } from '../../types';
import { analogSummary, drawdownPos, fmtKstDateTime, fmtShortDate, summaryOf, trendTone, usd, ZONE_LABELS, zoneTone } from './btcStatus';
import { signedPct } from './marketOverview';

const REFRESH_MS = 5 * 60 * 1000;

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

  const { facts, texts, note } = data;
  const summary = summaryOf(data);

  return (
    <div className="ios-card rounded-2xl px-4 py-3">
      <div className="flex items-baseline justify-between mb-1.5">
        <p className="text-[12px] font-bold text-label-primary">지금 비트코인 상황</p>
        <p className="text-[10px] text-label-tertiary num">
          {note ? `해설 ${fmtKstDateTime(note.generated_at)} 업데이트` : `판정 ${fmtKstDateTime(data.computed_at)}`}
        </p>
      </div>

      <p className="text-[15px] font-bold text-label-primary leading-snug">{summary.headline}</p>
      {summary.body && <p className="text-[12px] text-label-secondary leading-relaxed mt-1">{summary.body}</p>}

      <div className="h-px bg-separator my-3" />

      <div className="space-y-3">
        <Row label="국면" value={`${texts.phase_label} ${facts.phase.drawdown_pct.toFixed(0)}%`} tone="text-label-primary"
          aside={`최고 종가 후 ${facts.phase.days_since_ath}일째`}>
          <DrawdownBar pct={facts.phase.drawdown_pct} bottoms={facts.phase.past_bottoms.map(b => b.drawdown_pct)} />
        </Row>
        <Row label="가격 수준" value={facts.valuation.zone} tone={zoneTone(facts.valuation.zone_index)}
          aside={`평균 매입단가 ${usd(facts.valuation.realized_price)} 대비 ${signedPct(facts.valuation.vs_realized_pct, 0)}`}>
          <ZoneScale index={facts.valuation.zone_index} />
        </Row>
        <Row label="추세" value={facts.trend.label} tone={trendTone(facts.trend.state)}
          aside={`50일 평균 ${usd(facts.trend.sma50)} 대비 ${signedPct(facts.trend.vs_sma50_pct, 0)}`} />
        <Row label="과거 비슷했던 때" value={analogSummary(facts.analogs)} tone="text-label-primary" />
      </div>

      <button
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        className="mt-3 flex items-center gap-1 text-[11px] font-medium text-acc-brand"
      >
        근거 자세히 보기
        <CaretDown className={`w-2.5 h-2.5 transition-transform ${open ? 'rotate-180' : ''}`} weight="bold" />
      </button>
      {open && (
        <ul className="mt-2 space-y-2">
          {[['국면', texts.phase], ['가격 수준', texts.valuation], ['추세', texts.trend], ['과거 비슷했던 때', texts.analogs]].map(([k, t]) => (
            <li key={k} className="text-[11px] text-label-secondary leading-relaxed">
              <span className="font-semibold text-label-primary">{k}</span> {t}
            </li>
          ))}
        </ul>
      )}

      <p className="text-[9px] text-label-quaternary mt-3 leading-relaxed">
        가격 {fmtKstDateTime(data.computed_at)} 기준 · 일봉 이력 {fmtShortDate(data.history_as_of)}까지 · 출처 {data.sources.join(', ')}
        <br />과거 기록을 정리한 정보이며 투자 권유가 아닙니다.
      </p>
    </div>
  );
}

interface RowProps {
  label: string;
  value: string;
  tone: string;
  aside?: string;
  children?: ReactNode;
}

function Row({ label, value, tone, aside, children }: RowProps) {
  return (
    <div>
      <div className="flex items-baseline gap-2">
        <span className="text-[10px] text-label-tertiary flex-shrink-0">{label}</span>
        <span className={`text-[13px] font-bold ${tone}`}>{value}</span>
        {aside && <span className="ml-auto text-[10px] text-label-tertiary num text-right">{aside}</span>}
      </div>
      {children}
    </div>
  );
}

/** 0%(왼쪽)~-100%(오른쪽) 막대. 점은 지금, 세로 눈금은 과거 약세장 바닥. */
function DrawdownBar({ pct, bottoms }: { pct: number; bottoms: number[] }) {
  return (
    <div className="mt-1.5">
      <div className="relative h-1.5 rounded-full bg-fill-primary">
        {bottoms.map((b, i) => (
          <span key={i} className="absolute top-1/2 h-3 w-px -translate-y-1/2 bg-label-quaternary" style={{ left: `${drawdownPos(b)}%` }} />
        ))}
        <span
          className="absolute top-1/2 w-2.5 h-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-acc-red ring-2 ring-sys-card"
          style={{ left: `${drawdownPos(pct)}%` }}
        />
      </div>
      <div className="flex justify-between text-[9px] text-label-quaternary mt-0.5">
        <span>최고 종가</span><span>눈금: 과거 바닥</span><span>-100%</span>
      </div>
    </div>
  );
}

function ZoneScale({ index }: { index: number }) {
  return (
    <div className="grid grid-cols-5 gap-0.5 mt-1.5">
      {ZONE_LABELS.map((z, i) => (
        <span
          key={z}
          className={`text-center text-[9px] py-0.5 rounded ${i === index ? `bg-fill-primary font-bold ${zoneTone(i)}` : 'text-label-quaternary'}`}
        >
          {z}
        </span>
      ))}
    </div>
  );
}
