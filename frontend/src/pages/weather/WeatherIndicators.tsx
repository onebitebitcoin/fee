// 날씨를 정한 지표를 막대 그래프로 보여 준다. 가장 중요한 긍정·부정 비율을 위에 둔다.
// 뉴스·커뮤니티 막대는 길이가 긍정·부정 비율이고, 진하기가 활성도(평소 대비 글 수)다.
// 코인니스 독자 투표 막대는 길이가 상승·하락 투표 비율이고, 활성도 대신 평소 하락 비율을 적는다.
// 기상도 페이지 위쪽 카드에서 '지금' 또는 달력에서 고른 날짜의 수치를 그린다. 값이 없는 지표는 '자료 없음'으로 표시한다.
// 건수 같은 세부 숫자는 그래프 아래에 두지 않고, 물음표 설명 안의 IndicatorNumbers 로만 보여 준다.
import type { ReactNode } from 'react';
import type { WeatherInputs } from '../../types';
import { activityOpacity, activityWord, newsShares, priceBar, pricePos, readerNote } from './weather';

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
function MoodBar({ label, pos, neg, ratio, missing, note, posWord = '긍정', negWord = '부정' }: {
  label: string; pos?: number; neg?: number; ratio?: number | null; missing: string;
  /** 오른쪽 아래 문구. 없으면 활성도(평소 대비 글 수)를 적는다 */
  note?: string; posWord?: string; negWord?: string;
}) {
  const shares = newsShares(pos, neg);
  const opacity = activityOpacity(ratio);
  if (!shares && ratio == null && note == null) return <Row label={label} value="-" valueTone="text-label-tertiary"><Missing text={missing} /></Row>;
  return (
    <Row label={label} value={shares ? `${negWord} ${shares.neg.toFixed(0)}%` : '분위기 자료 없음'} valueTone={shares ? negTone(shares.neg) : 'text-label-tertiary'}>
      <div className="relative flex h-3 rounded-full overflow-hidden bg-fill-primary mb-1" style={{ opacity }}
        role="img" aria-label={`${label}: ${posWord} ${shares?.pos.toFixed(0) ?? '-'}%, ${negWord} ${shares?.neg.toFixed(0) ?? '-'}%, ${note ?? `활성도 ${ratio == null ? '자료 없음' : `평소의 ${ratio.toFixed(1)}배`}`}`}>
        {shares ? (
          <>
            <span className="bg-acc-green" style={{ width: `${shares.pos}%` }} />
            <span className="bg-acc-red" style={{ width: `${shares.neg}%` }} />
          </>
        ) : <span className="w-full bg-label-tertiary" />}
        <span className="absolute -top-0.5 -bottom-0.5 left-1/2 border-l-2 border-sys-card" />
      </div>
      <div className="flex justify-between gap-2 text-[10px] num">
        <span className={shares ? 'text-acc-green font-semibold' : 'text-label-tertiary'}>{shares ? `${posWord} ${shares.pos.toFixed(0)}%` : '분위기 분류 전'}</span>
        <span className="text-label-secondary whitespace-nowrap">
          {note ?? (ratio == null ? '활성도 자료 없음' : `${activityWord(ratio)} · 평소의 ${ratio.toFixed(1)}배`)}
        </span>
      </div>
    </Row>
  );
}

export function WeatherIndicators({ inputs }: { inputs: WeatherInputs }) {
  const chg = inputs.change_24h_pct;
  return (
    <div className="space-y-4">
      <MoodBar label="뉴스 분위기 · 활성도" pos={inputs.news_positive_count} neg={inputs.news_negative_count}
        ratio={inputs.news_activity_ratio} missing="뉴스 자료 없음" />
      <MoodBar label="커뮤니티 분위기 · 활성도" pos={inputs.community_positive_count} neg={inputs.community_negative_count}
        ratio={inputs.community_volume_ratio} missing="커뮤니티 자료 없음" />
      <MoodBar label="코인니스 독자 투표" pos={inputs.reader_bull_count} neg={inputs.reader_bear_count}
        posWord="상승" negWord="하락" missing="독자 투표 자료 없음"
        note={inputs.reader_bull_count == null ? undefined : readerNote(inputs.reader_bear_pct, inputs.reader_baseline_pct)} />
      <Row label="가격 (24시간)" value={chg == null ? '-' : `${chg > 0 ? '+' : ''}${chg.toFixed(1)}%`}
        valueTone={chg == null ? 'text-label-tertiary' : chg < 0 ? 'text-acc-red' : 'text-acc-green'}>
        {chg == null ? <Missing text="가격 자료 없음" /> : (
          <>
            <div className="relative h-2.5 rounded-full bg-fill-primary mb-3.5">
              <span className={`absolute inset-y-0 rounded-full ${chg < 0 ? 'bg-acc-red' : 'bg-acc-green'}`}
                style={{ left: `${priceBar(chg).left}%`, width: `${Math.max(priceBar(chg).width, 0.8)}%` }} />
              <Tick pos={pricePos(-7)} label="-7%" />
              <Tick pos={pricePos(-3)} label="-3%" />
              <Tick pos={50} label="0" />
              <Tick pos={pricePos(5)} label="+5%" />
            </div>
          </>
        )}
      </Row>
    </div>
  );
}

const n = (v?: number) => (v == null ? '-' : v.toLocaleString());

/** 물음표 설명 안에 넣는 세부 숫자: 감성별 건수와 24시간·평소 글 수. */
const pctText = (v: number | null | undefined) => (v == null ? '-' : `${v.toFixed(0)}%`);

export function IndicatorNumbers({ inputs }: { inputs: WeatherInputs }) {
  const neg = inputs.negative_pct ?? inputs.news_negative_pct;
  const rows: [string, string][] = [
    ['판정에 쓴 부정 비율 (뉴스·커뮤니티·독자 투표 평균)', neg == null ? '-' : `${neg.toFixed(0)}%`],
    ['뉴스 긍정·중립·부정', `${n(inputs.news_positive_count)} · ${n(inputs.news_neutral_count)} · ${n(inputs.news_negative_count)}건`],
    ['뉴스 최근 24시간 / 평소 하루', `${n(inputs.news_total_24h)} / ${n(inputs.news_avg_7d == null ? undefined : Math.round(inputs.news_avg_7d))}건`],
    ['커뮤니티 긍정·중립·부정', `${n(inputs.community_positive_count)} · ${n(inputs.community_neutral_count)} · ${n(inputs.community_negative_count)}개`],
    ['커뮤니티 최근 24시간 / 평소 하루', `${n(inputs.community_last_24h)} / ${n(inputs.community_avg_7d == null ? undefined : Math.round(inputs.community_avg_7d))}개`],
    ['코인니스 독자 상승·하락 투표', `${n(inputs.reader_bull_count)} · ${n(inputs.reader_bear_count)}표`],
    ['독자 하락 비율 / 평소', `${pctText(inputs.reader_bear_pct)} / ${pctText(inputs.reader_baseline_pct)}`],
    ['판정에 넣은 독자 부정 비율', pctText(inputs.reader_negative_pct)],
  ];
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 num">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt>{k}</dt>
          <dd className="text-right font-semibold text-label-primary">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
