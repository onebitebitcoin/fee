// 크리스마스 장식 상태를 메뉴와 장식 컴포넌트가 함께 쓰는 훅.
// 화면을 켜 둔 채 기간이 끝나도 장식이 사라지도록 1분마다 다시 판정한다.
import { useSyncExternalStore } from 'react';
import { applySeason, isChristmasSeason, loadDecorOff, saveDecorOff } from './season';

export type SeasonState = 'none' | 'on' | 'off';

const RECHECK_MS = 60_000;
const listeners = new Set<() => void>();
let decorOff = loadDecorOff();

function getState(): SeasonState {
  if (!isChristmasSeason()) return 'none';
  return decorOff ? 'off' : 'on';
}

export function syncSeason(): void {
  applySeason(getState() === 'on');
  listeners.forEach(notify => notify());
}

export function setDecor(on: boolean): void {
  decorOff = !on;
  saveDecorOff(decorOff);
  syncSeason();
}

function subscribe(notify: () => void): () => void {
  listeners.add(notify);
  const id = setInterval(syncSeason, RECHECK_MS);
  return () => {
    listeners.delete(notify);
    clearInterval(id);
  };
}

/** none = 기간이 아님, on = 장식 켜짐, off = 기간이지만 사용자가 끔 */
export function useSeason(): SeasonState {
  return useSyncExternalStore(subscribe, getState);
}
