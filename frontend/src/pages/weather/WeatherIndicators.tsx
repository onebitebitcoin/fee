// 날씨를 정한 세 지표를 막대 그래프로 보여 준다: 24시간 가격 변화, 뉴스 긍정·부정 비율, 커뮤니티 활성도.
// 지금 날씨(기상도 페이지 위)와 달력에서 고른 날짜(아래)에서 함께 쓴다. 값이 없는 지표는 '자료 없음'으로 표시한다.
import type { ReactNode } from 'react';
import type { WeatherInputs } from '../../types';
import { activityPos, newsShares, priceBar, pricePos } from './weather';

const TREND_LABEL: Record<number, string> = { 1: '상승 추세', [-1]: '하락 추세', 0: '추세 혼조' };

function Row({ label, value, valueTone = 'text-label-primary', children }: { label: string; value: ReactNode; valueTone?: string; children: ReactNode }) {
  return (
    <div>
      <div className="flex items-baseline justify-between mb-1.5">
        <span className="text-[11px] font-semibold text-label-secondary">{label}</span>
        <span className={`text-[13px] font-bold num ${valueTone}`}>{value}</span>
      </div>
      {children}
    </div>
  );
}

function Missing({ text }: { text: string }) {
  return <p className="text-[11px] text-label-tertiary py-1">{text}</p>;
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

export function WeatherIndicators({ inputs }: { inputs: WeatherInputs }) {
  const chg = inputs.change_24h_pct;
  const shares = newsShares(inputs.news_positive_count, inputs.news_negative_count);
  const ratio = inputs.community_volume_ratio;
  return (
    <div className="space-y-5">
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

      <Row label="뉴스 분위기" value={shares ? `부정 ${shares.neg.toFixed(0)}%` : '-'}
        valueTone={!shares ? 'text-label-tertiary' : shares.neg >= 50 ? 'text-acc-red' : shares.neg >= 40 ? 'text-acc-orange' : 'text-acc-green'}>
        {!shares ? <Missing text="분류된 뉴스가 적어 판정에 쓰지 않았습니다" /> : (
          <>
            <div className="relative flex h-2.5 rounded-full overflow-hidden mb-1">
              <span className="bg-acc-green" style={{ width: `${shares.pos}%` }} />
              <span className="bg-acc-red" style={{ width: `${shares.neg}%` }} />
              <span className="absolute -top-0.5 -bottom-0.5 left-1/2 border-l-2 border-sys-card" />
            </div>
            <div className="flex justify-between text-[10px] num">
              <span className="text-acc-green font-semibold">긍정 {inputs.news_positive_count ?? 0}건</span>
              {inputs.news_neutral_count != null && <span className="text-label-tertiary">중립 {inputs.news_neutral_count}건</span>}
              <span className="text-acc-red font-semibold">부정 {inputs.news_negative_count ?? 0}건</span>
            </div>
          </>
        )}
      </Row>

      <Row label="커뮤니티 활성도" value={ratio == null ? '-' : `평소의 ${ratio.toFixed(1)}배`}
        valueTone={ratio == null ? 'text-label-tertiary' : ratio >= 2 ? 'text-acc-red' : ratio >= 1.3 ? 'text-acc-orange' : 'text-label-primary'}>
        {ratio == null ? <Missing text="커뮤니티 자료 없음" /> : (
          <>
            <div className="relative h-2.5 rounded-full bg-fill-primary mb-4">
              <span className={`absolute inset-y-0 left-0 rounded-full ${ratio >= 2 ? 'bg-acc-red' : ratio >= 1.3 ? 'bg-acc-orange' : 'bg-acc-blue'}`}
                style={{ width: `${activityPos(ratio)}%` }} />
              <Tick pos={activityPos(1)} label="평소" />
              <Tick pos={activityPos(2)} label="2배" />
            </div>
            {inputs.community_last_24h != null && inputs.community_avg_7d != null && (
              <p className="text-[10px] text-label-tertiary num">
                최근 24시간 글 {inputs.community_last_24h.toLocaleString()}개 · 평소 하루 {Math.round(inputs.community_avg_7d).toLocaleString()}개
              </p>
            )}
          </>
        )}
      </Row>
    </div>
  );
}
