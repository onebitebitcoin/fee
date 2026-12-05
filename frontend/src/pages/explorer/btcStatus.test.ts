import { describe, expect, it } from 'vitest';
import type { BtcStatusResponse } from '../../types';
import { analogSummary, drawdownPos, fmtKstDateTime, fmtShortDate, summaryOf, trendTone, usd, zoneTone } from './btcStatus';

const base = {
  texts: { headline: '약세장 · 가격 수준 매우 쌈 · 추세 하락', phase_label: '약세장', phase: '', valuation: '', trend: '', analogs: '' },
  note: null,
} as unknown as BtcStatusResponse;

describe('btcStatus', () => {
  it('LLM 해설이 있으면 그 제목과 본문을, 없으면 템플릿 제목만 쓴다', () => {
    expect(summaryOf(base)).toEqual({ headline: '약세장 · 가격 수준 매우 쌈 · 추세 하락', body: null, byLlm: false });
    const withNote = { ...base, note: { headline: '싸지만 하락 중', body: '본문', generated_at: '', model: 'sonnet', source: 'llm' } };
    expect(summaryOf(withNote as BtcStatusResponse)).toEqual({ headline: '싸지만 하락 중', body: '본문', byLlm: true });
  });

  it('과거 비슷했던 때를 한 줄로 줄인다', () => {
    expect(analogSummary({ days: 396, episodes: 5, up_pct: 98, worst_dip_pct: -48 })).toBe('1년 뒤 오름 98% · 그 사이 최대 -48% · 5번');
    expect(analogSummary({ days: 0, episodes: 0 })).toBe('같은 상태였던 날 없음');
  });

  it('하락률을 0~100 막대 위치로 바꾼다', () => {
    expect(drawdownPos(-66.4)).toBeCloseTo(66.4);
    expect(drawdownPos(3)).toBe(0);
    expect(drawdownPos(-120)).toBe(100);
  });

  it('가격 수준과 추세에 색을 정한다', () => {
    expect(zoneTone(0)).toBe('text-acc-green');
    expect(zoneTone(4)).toBe('text-acc-red');
    expect(trendTone(1)).toBe('text-acc-green');
    expect(trendTone(-1)).toBe('text-acc-red');
    expect(trendTone(0)).toBe('text-acc-orange');
  });

  it('시각은 한국 시간, 일봉 날짜는 그대로 쓴다', () => {
    expect(fmtKstDateTime('2026-12-05T22:30:00+00:00')).toBe('12.6 07:30');
    expect(fmtShortDate('2026-12-04')).toBe('12.4');
    expect(usd(52058.9)).toBe('$52,059');
  });
});
