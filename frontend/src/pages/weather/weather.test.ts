import { describe, expect, it } from 'vitest';
import { kstToday, monthGrid, monthSummary, shiftMonth, skyEffects, WEATHER_META, WEATHER_ORDER } from './weather';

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

  it('달 이동과 그 달 날씨별 일수', () => {
    expect(shiftMonth(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
    expect(shiftMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    const daily = { '2026-11-30': 'cloudy', '2026-12-01': 'cloudy', '2026-12-03': 'thunder', '2026-12-04': 'storm', '2026-12-05': 'storm' } as const;
    expect(monthSummary(daily, 2026, 12)).toEqual([{ key: 'cloudy', days: 1 }, { key: 'thunder', days: 1 }, { key: 'storm', days: 2 }]);
  });
});
