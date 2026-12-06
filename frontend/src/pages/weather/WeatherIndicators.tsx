// 날씨를 정한 지표를 막대 그래프로 보여 준다. 가장 중요한 긍정·부정 비율을 위에 둔다.
// 뉴스·커뮤니티 막대는 길이가 긍정·부정 비율이고, 진하기가 활성도(평소 대비 글 수)다.
// 기상도 페이지 위쪽 카드에서 '지금' 또는 달력에서 고른 날짜의 수치를 그린다. 값이 없는 지표는 '자료 없음'으로 표시한다.
import type { ReactNode } from 'react';
import type { WeatherInputs } from '../../types';
import { activityOpacity, activityWord, newsShares, priceBar, pricePos } from './weather';

const TREND_LABEL: Record<number, string> = { 1: '상승 추세', [-1]: '하락 추세', 0: '추세 혼조' };

function Row({ label, value, valueTone = 'text-label-primary', children }: { label: string; value: ReactNode; valueTone?: string; children: ReactNode }) {
  return (
    <div>
      <div className="flex items-baseline justify-between mb-1">
        <span className="text-[11px] font-semibold text-label-secondary">{label}</span>
        <span className={`text-[13px] font-bold num ${valueTone}`}>{value}</span>
      </div>
      {children}
    </div>
  );
}

function Missing({ text }: { text: string }) {
  return <p className="text-[11px] text-label-tertiary">{text}</p>;
}

/** 눈금 하나(세로 점선)와 그 아래 글자 */
function Tick({ pos, label }: { pos: number; label: string }) {
  return (
    <>
      <span className="absolute -top-0.5 -bottom-0.5 border-l border-dashed border-label-tertiary" style={{ left: `${pos}%` }} />
      <span className="absolute top-full mt-0.5 -translate-x-1/2 text-[9px] text-label-tertiary num whitespace-nowrap" style={{ left: `${pos}%` }}>{label}</span>
    </>
  );
}

const negTone = (neg: number) => (neg >= 50 ? 'text-acc-red' : neg >= 40 ? 'text-acc-orange' : 'text-acc-green');

/** 긍정·부정 비율 막대. 진하기 = 활성도. 분위기 자료가 없고 활성도만 있으면 회색 막대를 활성도 진하기로 그린다. */
function MoodBar({ label, pos, neg, neutral, ratio, unit, total, avg, missing }: {
  label: string; pos?: number; neg?: number; neutral?: number; ratio?: number | null; unit: string;
  total?: number; avg?: number; missing: string;
}) {
  const shares = newsShares(pos, neg);
  const opacity = activityOpacity(ratio);
  if (!shares && ratio == null) return <Row label={label} value="-" valueTone="text-label-tertiary"><Missing text={missing} /></Row>;
  return (
    <Row label={label} value={shares ? `부정 ${shares.neg.toFixed(0)}%` : '분위기 자료 없음'} valueTone={shares ? negTone(shares.neg) : 'text-label-tertiary'}>
      <div className="relative flex h-3 rounded-full overflow-hidden bg-fill-primary mb-1" style={{ opacity }}
        role="img" aria-label={`${label}: 긍정 ${shares?.pos.toFixed(0) ?? '-'}%, 부정 ${shares?.neg.toFixed(0) ?? '-'}%, 활성도 ${ratio == null ? '자료 없음' : `평소의 ${ratio.toFixed(1)}배`}`}>
        {shares ? (
          <>
            <span className="bg-acc-green" style={{ width: `${shares.pos}%` }} />
            <span className="bg-acc-red" style={{ width: `${shares.neg}%` }} />
          </>
        ) : <span className="w-full bg-label-tertiary" />}
        <span className="absolute -top-0.5 -bottom-0.5 left-1/2 border-l-2 border-sys-card" />
      </div>
      <div className="flex justify-between gap-2 text-[10px] num">
        {shares ? (
          <span>
            <span className="text-acc-green font-semibold">긍정 {pos ?? 0}</span>
            <span className="text-label-tertiary"> · 중립 {neutral ?? 0} · </span>
            <span className="text-acc-red font-semibold">부정 {neg ?? 0}</span>
          </span>
        ) : <span className="text-label-tertiary">분위기 분류 전</span>}
        <span className="text-label-secondary whitespace-nowrap">
          {ratio == null ? '활성도 자료 없음' : `${activityWord(ratio)} · 평소의 ${ratio.toFixed(1)}배`}
        </span>
      </div>
      {total != null && avg != null && (
        <p className="text-[9px] text-label-tertiary num mt-0.5">최근 24시간 {unit} {total.toLocaleString()}개 · 평소 하루 {Math.round(avg).toLocaleString()}개</p>
      )}
    </Row>
  );
}

export function WeatherIndicators({ inputs }: { inputs: WeatherInputs }) {
  const chg = inputs.change_24h_pct;
  const neg = inputs.negative_pct ?? inputs.news_negative_pct;
  return (
    <div className="space-y-4">
      {neg != null && (
        <p className="flex items-baseline justify-between rounded-lg bg-fill-tertiary px-2.5 py-1.5 text-[11px] text-label-secondary">
          <span>판정에 쓴 부정 비율 <span className="text-label-tertiary">(뉴스·커뮤니티 평균)</span></span>
          <span className={`text-[13px] font-bold num ${negTone(neg)}`}>{neg.toFixed(0)}%</span>
        </p>
      )}
      <MoodBar label="뉴스 분위기 · 활성도" pos={inputs.news_positive_count} neg={inputs.news_negative_count}
        neutral={inputs.news_neutral_count} ratio={inputs.news_activity_ratio} unit="기사"
        total={inputs.news_total_24h} avg={inputs.news_avg_7d} missing="뉴스 자료 없음" />
      <MoodBar label="커뮤니티 분위기 · 활성도" pos={inputs.community_positive_count} neg={inputs.community_negative_count}
        neutral={inputs.community_neutral_count} ratio={inputs.community_volume_ratio} unit="글"
        total={inputs.community_last_24h} avg={inputs.community_avg_7d} missing="커뮤니티 자료 없음" />
      <Row label="가격 (24시간)" value={chg == null ? '-' : `${chg > 0 ? '+' : ''}${chg.toFixed(1)}%`}
        valueTone={chg == null ? 'text-label-tertiary' : chg < 0 ? 'text-acc-red' : 'text-acc-green'}>
        {chg == null ? <Missing text="가격 자료 없음" /> : (
          <>
            <div className="relative h-2.5 rounded-full bg-fill-primary mb-4">
              <span className={`absolute inset-y-0 rounded-full ${chg < 0 ? 'bg-acc-red' : 'bg-acc-green'}`}
                style={{ left: `${priceBar(chg).left}%`, width: `${Math.max(priceBar(chg).width, 0.8)}%` }} />
              <Tick pos={pricePos(-7)} label="-7%" />
              <Tick pos={pricePos(-3)} label="-3%" />
              <Tick pos={50} label="0" />
              <Tick pos={pricePos(5)} label="+5%" />
            </div>
            {inputs.trend_state != null && <p className="text-[10px] text-label-tertiary">50일 평균 기준 {TREND_LABEL[inputs.trend_state]}</p>}
          </>
        )}
      </Row>
    </div>
  );
}
