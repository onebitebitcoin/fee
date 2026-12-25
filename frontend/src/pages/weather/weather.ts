// 비트코인 기상도: 날씨별 하늘 색·효과 수, 애니메이션 요소 위치, 달력 격자. 화면 컴포넌트는 이 값만 그린다.
import type { ExpectPoint, WeatherKey } from '../../types';

export interface WeatherMeta {
  name: string;
  /** 하늘 배경색 */
  sky: string;
  /** 하늘 위 글자색. 어두운 하늘(뇌우·폭풍)은 밝은 글자 */
  ink: string;
  /** 달력 칸·색 설명에 쓰는 색. 작은 칸에서도 맑음과 구름 조금이 갈리도록 맑음은 노랑으로 둔다 */
  swatch: string;
  sun: boolean;
  sparkles: number;
  clouds: number;
  cloudColor: string;
  drops: number;
  /** 빗줄기 기울기(도) */
  tilt: number;
  winds: number;
  /** 번개 주기. null 이면 번개 없음 */
  flash: string | null;
  fast: boolean;
}

export const WEATHER_ORDER: WeatherKey[] = ['clear', 'partly', 'cloudy', 'rain', 'thunder', 'storm'];

export const WEATHER_META: Record<WeatherKey, WeatherMeta> = {
  clear:   { name: '맑음', sky: '#A9D3EE', ink: '#1A0A02', swatch: '#F2C94C', sun: true, sparkles: 14, clouds: 0, cloudColor: '#FFFFFF', drops: 0, tilt: 0, winds: 0, flash: null, fast: false },
  partly:  { name: '구름 조금', sky: '#BBD3E3', ink: '#1A0A02', swatch: '#A9CFEA', sun: true, sparkles: 0, clouds: 3, cloudColor: '#FFFFFF', drops: 0, tilt: 0, winds: 0, flash: null, fast: false },
  cloudy:  { name: '흐림', sky: '#BDB9B0', ink: '#1A0A02', swatch: '#C4BFB5', sun: false, sparkles: 0, clouds: 6, cloudColor: '#E8E4DC', drops: 0, tilt: 0, winds: 0, flash: null, fast: false },
  rain:    { name: '비', sky: '#97A2AD', ink: '#1A0A02', swatch: '#8C98A5', sun: false, sparkles: 0, clouds: 6, cloudColor: '#CDD1D6', drops: 40, tilt: 4, winds: 0, flash: null, fast: false },
  thunder: { name: '뇌우', sky: '#5F6573', ink: '#F5F0E8', swatch: '#5F6573', sun: false, sparkles: 0, clouds: 7, cloudColor: '#8C919B', drops: 55, tilt: 6, winds: 0, flash: '5.5s', fast: false },
  storm:   { name: '폭풍', sky: '#3E434E', ink: '#F5F0E8', swatch: '#3A3F4A', sun: false, sparkles: 0, clouds: 8, cloudColor: '#6B707A', drops: 80, tilt: 18, winds: 9, flash: '3.6s', fast: true },
};

/** 판정 기준. scripts/btc_weather.py 의 raw_level·next_state 와 같은 내용을 사람이 읽는 말로 적는다.
 *  부정 비율 = 뉴스와 커뮤니티 부정 비율의 평균(combined_negative). */
export const WEATHER_RULES: Record<WeatherKey, string> = {
  clear: '상승 추세이고 부정 비율 30% 미만, 또는 24시간 +5% 넘게 반등',
  partly: '상승 또는 혼조 추세, 부정 비율 40% 미만',
  cloudy: '하락 추세지만 24시간 변동이 -3%보다 작음, 또는 부정 비율이 높아도 24시간 +3% 이상 상승',
  rain: '24시간 -3% ~ -7%, 또는 +3% 미만이면서 부정 비율 45% 이상',
  thunder: '24시간 -7% 넘게 하락, 또는 +3% 미만이면서 부정 비율 50% 이상이고 커뮤니티 글이 평소 2배 이상',
  storm: '뇌우 조건이 24시간 넘게 이어짐',
};

export interface SkyEffects {
  sparkles: { left: string; top: string; dur: string; delay: string }[];
  clouds: { top: string; scale: number; dur: string; delay: string; opacity: number }[];
  winds: { top: string; len: string; dur: string; delay: string }[];
  drops: { left: string; len: string; dur: string; delay: string }[];
}

const seq = <T,>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));

/** 애니메이션 요소의 위치·속도. 무작위 대신 순번으로 흩어 놓아 렌더마다 같은 모양이 나온다. 음수 delay 로 처음부터 흩어진 상태에서 시작한다. */
export function skyEffects(key: WeatherKey, height: number): SkyEffects {
  const m = WEATHER_META[key];
  const cloudBase = m.fast ? 7 : 26;
  return {
    sparkles: seq(m.sparkles, i => ({
      left: `${(i * 29 + 8) % 92}%`, top: `${Math.round(height * 0.4 + ((i * 37) % (height * 0.5)))}px`,
      dur: `${3 + (i % 4) * 0.7}s`, delay: `-${((i * 0.61) % 4).toFixed(2)}s`,
    })),
    clouds: seq(m.clouds, i => ({
      top: `${Math.round(((i * 47) % Math.max(40, height - 70)) - 10)}px`, scale: +(0.7 + (i % 3) * 0.3).toFixed(2),
      dur: `${cloudBase + (i % 4) * (m.fast ? 2 : 7)}s`, delay: `-${((i * 5.3) % cloudBase).toFixed(1)}s`,
      opacity: +(0.75 + (i % 3) * 0.08).toFixed(2),
    })),
    winds: seq(m.winds, i => ({
      top: `${Math.round(20 + ((i * 83) % Math.max(40, height - 40)))}px`, len: `${60 + (i % 3) * 40}px`,
      dur: `${(0.7 + (i % 3) * 0.25).toFixed(2)}s`, delay: `-${((i * 0.37) % 1).toFixed(2)}s`,
    })),
    drops: seq(m.drops, i => {
      const d = (m.fast ? 0.42 : 0.62) + (i % 5) * 0.07;
      return { left: `${((i * 37.3) % 100).toFixed(1)}%`, len: `${14 + (i % 4) * 5}px`, dur: `${d.toFixed(2)}s`, delay: `-${(((i * 0.173) % 1) * d).toFixed(2)}s` };
    }),
  };
}

/** 한국 시간 기준 오늘 날짜('2026-12-06'). */
export function kstToday(now: Date = new Date()): string {
  return new Date(now.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

export interface CalendarCell { date: string; day: number; inMonth: boolean }

/** 그 달 달력 격자(일요일 시작). 앞뒤 달 날짜로 주를 채운다. month 는 1~12. */
export function monthGrid(year: number, month: number): CalendarCell[][] {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const start = new Date(first.getTime() - first.getUTCDay() * 86400000);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const weeks = Math.ceil((first.getUTCDay() + lastDay) / 7);
  return seq(weeks, w => seq(7, d => {
    const dt = new Date(start.getTime() + (w * 7 + d) * 86400000);
    return { date: dt.toISOString().slice(0, 10), day: dt.getUTCDate(), inMonth: dt.getUTCMonth() === month - 1 };
  }));
}

/** 달 이동. (2026, 1) 에서 -1 이면 (2025, 12). */
export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const idx = year * 12 + (month - 1) + delta;
  return { year: Math.floor(idx / 12), month: (idx % 12) + 1 };
}

// ── 지표 그래프 ─────────────────────────────────────────────────

/** 가격 막대 눈금 끝(±%). 이보다 크게 움직이면 막대 끝에 붙인다. */
export const PRICE_SCALE = 15;

/** 0 을 가운데 둔 가격 변화 막대의 위치(%). 하락은 가운데에서 왼쪽, 상승은 오른쪽으로 뻗는다. */
export function priceBar(chgPct: number): { left: number; width: number } {
  const v = Math.max(-PRICE_SCALE, Math.min(PRICE_SCALE, chgPct));
  const w = (Math.abs(v) / PRICE_SCALE) * 50;
  return { left: v < 0 ? 50 - w : 50, width: w };
}

/** 가격 막대 위 눈금 위치(%). */
export const pricePos = (chgPct: number): number => 50 + (Math.max(-PRICE_SCALE, Math.min(PRICE_SCALE, chgPct)) / PRICE_SCALE) * 50;

/** 뉴스 감성 막대: 긍정·부정 비율(%). 긍정·부정이 하나도 없으면 null. 중립은 비율에서 뺀다(판정과 같은 기준). */
export function newsShares(pos?: number, neg?: number): { pos: number; neg: number } | null {
  const p = pos ?? 0, n = neg ?? 0;
  if (p + n === 0) return null;
  return { pos: (p / (p + n)) * 100, neg: (n / (p + n)) * 100 };
}

/** 활성도(평소의 몇 배) → 분위기 막대의 진하기(불투명도). 평소(1배)는 0.65, 2배 이상은 가장 진하게, 한산하면 옅게. */
export function activityOpacity(ratio: number | null | undefined): number {
  if (ratio == null) return 0.65;
  return Math.max(0.3, Math.min(1, 0.3 + 0.35 * ratio));
}

/** 활성도 한 단어. 막대 아래 글자에 쓴다. */
export function activityWord(ratio: number): string {
  return ratio >= 2 ? '매우 활발' : ratio >= 1.3 ? '활발' : ratio >= 0.8 ? '평소 수준' : '한산';
}

export interface ExpectScale { lo: number; hi: number; ys: number[] }

/** 시장 기대감 차트의 세로 범위. 값이 65~75% 안팎에 몰려 있어 0~100 으로 그리면 평평하므로,
 *  최솟값·최댓값에 2%p 여유를 두고 5 단위로 끊는다. ys 는 위쪽이 0, 아래쪽이 1 인 위치다. */
export function expectScale(values: number[]): ExpectScale {
  if (!values.length) return { lo: 0, hi: 100, ys: [] };
  const lo = Math.max(0, Math.floor((Math.min(...values) - 2) / 5) * 5);
  const hi = Math.min(100, Math.ceil((Math.max(...values) + 2) / 5) * 5);
  return { lo, hi, ys: values.map(v => (hi - v) / (hi - lo)) };
}

export interface LiqMark { i: number; t: string; side: 'long' | 'short'; musd: number }

/** 차트에 표시할 대규모 청산. 롱 청산은 가격을 끌어내린 큰 하락, 숏 청산은 밀어올린 큰 상승이다.
 *  같은 시각에 양쪽이 모두 크면 금액이 큰 쪽만 표시한다.
 *  기록 점은 직전 1시간 봉의 청산을 담으므로, t 는 그 봉이 시작한 시각(점 시각 - 1시간)이다. */
export function liqMarks(history: ExpectPoint[]): LiqMark[] {
  return history.flatMap((p, i): LiqMark[] => {
    const lg = p.liq_long ?? 0, sh = p.liq_short ?? 0;
    if (!lg && !sh) return [];
    const t = new Date(Date.parse(p.t) - 3_600_000).toISOString();
    return [lg >= sh ? { i, t, side: 'long', musd: lg } : { i, t, side: 'short', musd: sh }];
  });
}
