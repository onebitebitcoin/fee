import { describe, expect, it } from 'vitest';
import type { BtcStatusResponse } from '../../types';
import { bottomRange, chartEndYs, chartPaths, priceLevelPos, sliceChart, fmtKstDateTime, fmtShortDate, summaryOf, trendTone, usd, zoneTone } from './btcStatus';

const base = {
  texts: { headline: '약세장 · 가격 수준 매우 쌈 · 추세 하락', phase_label: '약세장', phase: '', valuation: '', trend: '', analogs: '' },
  note: null,
} as unknown as BtcStatusResponse;

describe('btcStatus', () => {
  it('LLM 해설이 있으면 그 제목과 본문을, 없으면 템플릿 제목만 쓴다', () => {
    expect(summaryOf(base)).toEqual({ headline: '약세장 · 가격 수준 매우 쌈 · 추세 하락', byLlm: false });
    const withNote = { ...base, note: { headline: '싸지만 하락 중', generated_at: '', model: 'sonnet', source: 'llm' } };
    expect(summaryOf(withNote as BtcStatusResponse)).toEqual({ headline: '싸지만 하락 중', byLlm: true });
  });

  it('가격과 50일 평균을 같은 눈금으로 그린다', () => {
    const { price, sma } = chartPaths([100, 50, 0], [null, 100, 50], 104, 106);
    expect(price).toBe('M2.0,3.0 L52.0,53.0 L102.0,103.0');
    expect(sma).toBe('M52.0,3.0 L102.0,53.0');
    expect(chartPaths([1], [null], 10, 10)).toEqual({ price: '', sma: '' });
  });

  it('과거 바닥 범위와 차트 기간 자르기', () => {
    expect(bottomRange([-92.7, -71.2, -84.5])).toEqual({ hi: -71.2, lo: -92.7 });
    expect(bottomRange([])).toBeNull();
    const chart = { dates: ['a', 'b', 'c', 'd'], closes: [1, 2, 3, 4], sma50: [null, null, 2, 3] };
    expect(sliceChart(chart, 2)).toEqual({ dates: ['c', 'd'], closes: [3, 4], sma50: [2, 3] });
    expect(sliceChart(chart, 10).closes).toEqual([1, 2, 3, 4]);
  });

  it('차트 끝 라벨 위치: 멀면 그대로, 가까우면 겹치지 않게 벌린다', () => {
    expect(chartEndYs([100, 0], [null, 100])).toEqual({ price: 1, sma: 0 });
    const near = chartEndYs([100, 0, 50], [null, null, 52]);
    expect(near.sma! < near.price).toBe(true);
    expect(near.price - near.sma!).toBeCloseTo(0.22);
    expect(chartEndYs([1, 2], [null, null]).sma).toBeNull();
  });

  it('하락률을 최고 종가 기준 가격 수준 위치로 바꾼다', () => {
    // 오른쪽 끝이 최고 종가: -66% 면 왼쪽부터 34% 까지 채운다
    expect(priceLevelPos(-66.4)).toBeCloseTo(33.6);
    expect(priceLevelPos(3)).toBe(100);
    expect(priceLevelPos(-120)).toBe(0);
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
