// '지금 비트코인 상황' 카드의 순수 계산 함수. 판정 자체는 서버(btc_status_facts.py)가 하고, 화면은 색·위치·시각 표기만 정한다.
import type { BtcStatusFacts, BtcStatusResponse } from '../../types';

/** 가격 수준 다섯 칸(매우 쌈 → 과열). 서버 VALUATION_ZONES 순서와 같다. */
export const ZONE_LABELS = ['매우 쌈', '쌈', '보통', '비쌈', '과열'] as const;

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

/** 맨 위 제목과 해설. LLM 해설이 있으면 그것을, 없으면 서버 템플릿 제목만 쓴다. */
export function summaryOf(s: BtcStatusResponse): { headline: string; body: string | null; byLlm: boolean } {
  if (s.note) return { headline: s.note.headline, body: s.note.body, byLlm: true };
  return { headline: s.texts.headline, body: null, byLlm: false };
}

export const usd = (v: number) => `$${Math.round(v).toLocaleString('en-US')}`;

/** 과거 비슷했던 때 한 줄: '1년 뒤 오름 98% · 그 사이 최대 -48% · 5번'. 같은 상태였던 날이 없으면 그렇게 적는다. */
export function analogSummary(a: BtcStatusFacts['analogs']): string {
  if (!a.days || a.up_pct === undefined || a.worst_dip_pct === undefined) return '같은 상태였던 날 없음';
  return `1년 뒤 오름 ${a.up_pct}% · 그 사이 최대 ${a.worst_dip_pct}% · ${a.episodes}번`;
}
