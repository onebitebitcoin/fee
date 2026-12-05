// '지금 비트코인 상황' 카드의 순수 계산 함수. 판정 자체는 서버(btc_status_facts.py)가 하고, 화면은 색·위치·시각 표기만 정한다.
import type { BtcStatusFacts, BtcStatusResponse } from '../../types';

/** 가격 수준 다섯 칸(매우 쌈 → 과열). 서버 VALUATION_ZONES 순서와 같다. */
export const ZONE_LABELS = ['매우 쌈', '쌈', '보통', '비쌈', '과열'] as const;
/** 각 칸의 MVRV 범위. 서버 VALUATION_ZONES 경계(1, 1.5, 2.5, 3.5)와 같다. */
export const ZONE_RANGES = ['1 미만', '1~1.5', '1.5~2.5', '2.5~3.5', '3.5 이상'] as const;

/** 가격 수준 색. 싼 쪽은 초록, 비싼 쪽은 주황·빨강. */
export function zoneTone(index: number): string {
  return ['text-acc-green', 'text-acc-green', 'text-label-primary', 'text-acc-orange', 'text-acc-red'][index] ?? 'text-label-primary';
}

export function trendTone(state: number): string {
  if (state > 0) return 'text-acc-green';
  if (state < 0) return 'text-acc-red';
  return 'text-acc-orange';
}

/** 고점 대비 하락률(-66.4) → 막대 위 위치(0~100). 0%가 왼쪽 끝, -100%가 오른쪽 끝. */
export function drawdownPos(pct: number): number {
  return Math.max(0, Math.min(100, -pct));
}

function kstPart(d: Date, opts: Intl.DateTimeFormatOptions): (type: string) => string {
  const parts = new Intl.DateTimeFormat('en-US', { ...opts, timeZone: 'Asia/Seoul' }).formatToParts(d);
  return (type: string) => parts.find(p => p.type === type)?.value ?? '';
}

/** '12.6 07:30' (한국 시간). */
export function fmtKstDateTime(iso: string): string {
  const get = kstPart(new Date(iso), { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return `${get('month')}.${get('day')} ${get('hour')}:${get('minute')}`;
}

/** 날짜만 있는 값('2026-12-04') → '12.4'. 일봉 날짜는 UTC 기준이라 시간대를 바꾸지 않는다. */
export function fmtShortDate(isoDate: string): string {
  const [, m, d] = isoDate.split('-').map(Number);
  return `${m}.${d}`;
}

/** 핵심 한 줄. LLM 한 줄이 있으면 그것을, 없으면 서버 템플릿 한 줄을 쓴다. */
export function summaryOf(s: BtcStatusResponse): { headline: string; byLlm: boolean } {
  return s.note ? { headline: s.note.headline, byLlm: true } : { headline: s.texts.headline, byLlm: false };
}

export const usd = (v: number) => `$${Math.round(v).toLocaleString('en-US')}`;

/** 추세 미니 차트 경로. 가격과 50일 평균을 같은 세로 눈금으로 그린다(평균이 없는 앞부분은 건너뛴다). */
export function chartPaths(closes: number[], sma: (number | null)[], w: number, h: number): { price: string; sma: string } {
  const vals = [...closes, ...sma.filter((v): v is number => v !== null)];
  if (closes.length < 2 || vals.length === 0) return { price: '', sma: '' };
  const hi = Math.max(...vals), lo = Math.min(...vals), span = hi - lo || 1;
  const x = (i: number) => ((i / (closes.length - 1)) * (w - 4) + 2).toFixed(1);
  const y = (v: number) => (((hi - v) / span) * (h - 6) + 3).toFixed(1);
  const line = (pts: [number, number][]) => pts.map(([i, v], k) => `${k ? 'L' : 'M'}${x(i)},${y(v)}`).join(' ');
  return {
    price: line(closes.map((v, i) => [i, v])),
    sma: line(sma.flatMap((v, i) => (v === null ? [] : [[i, v] as [number, number]]))),
  };
}

/** 과거 약세장 바닥들의 범위. 얕은 쪽(hi, 예 -71)과 깊은 쪽(lo, 예 -93). 바닥이 없으면 null. */
export function bottomRange(drawdowns: number[]): { hi: number; lo: number } | null {
  if (drawdowns.length === 0) return null;
  return { hi: Math.max(...drawdowns), lo: Math.min(...drawdowns) };
}

/** 추세 차트 기간. 서버는 4년치(1460일)를 보낸다. */
export const CHART_PERIODS = [
  { label: '6개월', days: 182 },
  { label: '1년', days: 365 },
  { label: '4년', days: 1460 },
] as const;

/** 차트 데이터에서 최근 days 일만 잘라 낸다. */
export function sliceChart(chart: BtcStatusFacts['chart'], days: number): BtcStatusFacts['chart'] {
  const from = Math.max(0, chart.closes.length - days);
  return { dates: chart.dates.slice(from), closes: chart.closes.slice(from), sma50: chart.sma50.slice(from) };
}
