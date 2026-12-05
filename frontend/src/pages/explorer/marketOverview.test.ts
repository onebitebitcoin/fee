import { describe, expect, it } from 'vitest';
import { signedPct, fmtHourKst, isSurging, maxIssueCount, windowLabel, parseNewsTime, sparkPoints } from './marketOverview';

describe('marketOverview', () => {
  it('스파크라인 좌표는 고가가 위(0), 저가가 아래(1)', () => {
    expect(sparkPoints([10, 20, 15])).toEqual([{ x: 0, y: 1 }, { x: 0.5, y: 0 }, { x: 1, y: 0.5 }]);
    expect(sparkPoints([5, 5])).toEqual([{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }]);
    expect(sparkPoints([])).toEqual([]);
  });

  it('급상승은 최근 6시간 기사 2건 이상', () => {
    expect(isSurging({ name: 'ETF', count: 9, recent: 2, items: [] })).toBe(true);
    expect(isSurging({ name: 'XRP', count: 21, recent: 1, items: [] })).toBe(false);
  });

  it('시간대 표기 없는 뉴스 시각은 UTC 로 읽는다', () => {
    expect(parseNewsTime('2026-11-08T20:30:31').toISOString()).toBe('2026-11-08T20:30:31.000Z');
    expect(parseNewsTime('2026-11-08T20:30:31+00:00').toISOString()).toBe('2026-11-08T20:30:31.000Z');
    expect(parseNewsTime('2026-11-08T20:40:44.011Z').toISOString()).toBe('2026-11-08T20:40:44.011Z');
  });

  it('차트 시각은 날짜와 한 번만 붙은 시로 쓴다(한국 시간)', () => {
    expect(fmtHourKst('2026-11-08T23:00:00+00:00')).toBe('11.9 08시');
    expect(fmtHourKst('2026-11-08T00:00:00+00:00')).toBe('11.8 09시');
  });
  it('주요 이슈 막대 기준은 1위가 아니라 가장 많은 기사 수다', () => {
    const k = (name: string, count: number) => ({ name, count, recent: 0, items: [] });
    expect(maxIssueCount([k('새 사건', 3), k('큰 사건', 40), k('기타', 5)])).toBe(40);
    expect(maxIssueCount([])).toBe(1);
  });

  it('집계 범위 문구는 내보낸 window_hours 를 따르고, 없으면 24시간이다', () => {
    expect(windowLabel(12)).toBe('최근 12시간');
    expect(windowLabel(undefined)).toBe('최근 24시간');
  });

  it('부호를 붙인다', () => {
    expect(signedPct(0.0078, 3)).toBe('+0.008%');
    expect(signedPct(-2.345, 1)).toBe('-2.3%');
  });
});
