import { describe, expect, it } from 'vitest';
import { activityOpacity, expectScale, liqMarks, activityWord, kstToday, monthGrid, newsShares, priceBar, pricePos, shiftMonth, skyEffects, WEATHER_META, WEATHER_ORDER } from './weather';

describe('weather', () => {
  it('날씨가 궂을수록 비가 많고, 뇌우·폭풍만 번개가 친다', () => {
    const drops = WEATHER_ORDER.map(k => skyEffects(k, 132).drops.length);
    expect(drops).toEqual([...drops].sort((a, b) => a - b));
    expect(WEATHER_ORDER.filter(k => WEATHER_META[k].flash)).toEqual(['thunder', 'storm']);
    expect(skyEffects('storm', 132).winds.length).toBeGreaterThan(0);
    expect(skyEffects('clear', 132).clouds).toHaveLength(0);
  });

  it('애니메이션 요소는 렌더마다 같은 위치에서 흩어져 시작한다', () => {
    expect(skyEffects('rain', 132)).toEqual(skyEffects('rain', 132));
    expect(skyEffects('rain', 132).drops.every(d => d.delay.startsWith('-'))).toBe(true);
  });

  it('한국 시간으로 오늘 날짜를 구한다', () => {
    expect(kstToday(new Date('2026-12-05T15:30:00Z'))).toBe('2026-12-06');
    expect(kstToday(new Date('2026-12-05T14:59:00Z'))).toBe('2026-12-05');
  });

  it('달력 격자는 일요일부터 시작하고 앞뒤 달 날짜로 주를 채운다', () => {
    const weeks = monthGrid(2026, 12);  // 2026-12-01 은 화요일
    expect(weeks).toHaveLength(5);
    expect(weeks[0][0]).toEqual({ date: '2026-11-29', day: 29, inMonth: false });
    expect(weeks[0][2]).toEqual({ date: '2026-12-01', day: 1, inMonth: true });
    expect(weeks[4][4]).toEqual({ date: '2026-12-31', day: 31, inMonth: true });
  });

  it('달 이동', () => {
    expect(shiftMonth(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
    expect(shiftMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
  });
});

describe('weather 지표 그래프', () => {
  it('가격 막대는 0 을 가운데 두고 하락은 왼쪽, 상승은 오른쪽으로 뻗는다', () => {
    expect(priceBar(-7.5)).toEqual({ left: 25, width: 25 });
    expect(priceBar(3)).toEqual({ left: 50, width: 10 });
    expect(priceBar(-40)).toEqual({ left: 0, width: 50 });
    expect(pricePos(-3)).toBe(40);
  });

  it('뉴스 비율은 긍정·부정만으로 나누고, 둘 다 없으면 null', () => {
    expect(newsShares(46, 54)).toEqual({ pos: 46, neg: 54 });
    expect(newsShares(0, 0)).toBeNull();
    expect(newsShares(undefined, 3)).toEqual({ pos: 0, neg: 100 });
  });
});

describe('활성도 진하기', () => {
  it('평소보다 글이 많을수록 막대가 진해진다', () => {
    expect(activityOpacity(1)).toBeCloseTo(0.65);
    expect(activityOpacity(2.5)).toBe(1);
    expect(activityOpacity(0)).toBe(0.3);
    expect(activityOpacity(null)).toBe(0.65);
    expect([0.5, 1, 1.5, 2.2].map(activityWord)).toEqual(['한산', '평소 수준', '활발', '매우 활발']);
  });
});

describe('expectScale', () => {
  it('값 범위에 여유를 두고 5 단위로 끊는다', () => {
    const s = expectScale([68.8, 72.5, 70]);
    expect([s.lo, s.hi]).toEqual([65, 75]);
    expect(s.ys[1]).toBeCloseTo(0.25);
    expect(expectScale([]).ys).toEqual([]);
    expect(expectScale([99.5]).hi).toBe(100);
  });
});

describe('liqMarks', () => {
  it('대규모 청산이 있는 시각만 고르고, 양쪽이 모두 크면 큰 쪽을 남긴다', () => {
    const h = [
      { t: '2026-12-05T00:05:00.000Z', up: 70 },
      { t: '2026-12-05T01:05:00.000Z', up: 68, liq_long: 331 },
      { t: '2026-12-05T02:05:00.000Z', up: 71, liq_long: 110, liq_short: 150 },
    ];
    expect(liqMarks(h)).toEqual([
      { i: 1, t: '2026-12-05T00:05:00.000Z', side: 'long', musd: 331 },   // 표시 시각은 직전 봉 시작
      { i: 2, t: '2026-12-05T01:05:00.000Z', side: 'short', musd: 150 },
    ]);
  });
});
