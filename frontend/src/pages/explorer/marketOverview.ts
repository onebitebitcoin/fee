// 첫 화면 시세 카드 보강(24시간 가격 추이)과 뉴스 키워드 카드의 순수 계산 함수.
import type { NewsKeyword } from '../../types';

/** 0~1 범위로 정규화한 스파크라인 좌표. y 는 위가 0(고가). 값이 하나뿐이면 가운데에 둔다. */
export function sparkPoints(values: number[]): { x: number; y: number }[] {
  if (values.length === 0) return [];
  const hi = Math.max(...values), lo = Math.min(...values), span = hi - lo;
  const n = values.length;
  return values.map((v, i) => ({ x: n === 1 ? 0.5 : i / (n - 1), y: span === 0 ? 0.5 : (hi - v) / span }));
}

/** 급상승: 최근 6시간 안에 2건 이상. */
export function isSurging(k: NewsKeyword): boolean {
  return k.recent >= 2;
}

/** 순위는 최근 기사에 가중치를 둬서 1위가 기사 수 최대가 아닐 수 있다. 막대 길이는 가장 많은 기사 수를 기준으로 잡는다. */
export function maxIssueCount(rank: NewsKeyword[]): number {
  return Math.max(1, ...rank.map(k => k.count));
}

/** 내보내기 파일의 집계 범위(window_hours). 이 필드가 없던 예전 파일은 24시간 집계였다. */
export function windowLabel(hours: number | null | undefined): string {
  return `최근 ${hours ?? 24}시간`;
}

/** my-news 의 crawled_at 은 시간대 표기가 빠진 경우가 있다. 빠졌으면 UTC 로 읽는다. */
export function parseNewsTime(at: string): Date {
  return new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(at) ? at : `${at}Z`);
}

/** 차트 양 끝 시각 — 한국 시간 '11.8 09시'. Intl 의 ko-KR 시 표기에는 이미 '시'가 붙으므로 숫자만 꺼내 조립한다. */
export function fmtHourKst(iso: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    month: 'numeric', day: 'numeric', hour: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Seoul',
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find(p => p.type === t)?.value ?? '';
  return `${get('month')}.${get('day')} ${get('hour')}시`;
}

export function fmtTimeKst(d: Date): string {
  return new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Seoul' }).format(d);
}

/** 부호를 붙인 퍼센트. */
export function signedPct(v: number, digits: number): string {
  return `${v >= 0 ? '+' : ''}${v.toFixed(digits)}%`;
}
