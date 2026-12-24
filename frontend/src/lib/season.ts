// ── 크리스마스 장식 기간과 켜고 끄기 ─────────────────────────────────────────
// 한국 시간 12월 1일 0시부터 26일이 끝날 때까지 매년 자동으로 켜진다. 색은 바꾸지 않고 장식만 더한다.
// 사용자가 메뉴에서 끄면 그 브라우저에 저장한다. 저장소가 막혀 있어도 화면은 정상 동작해야 하므로
// 저장소 접근은 모두 try/catch 로 감싼다(explorer/modeStorage.ts 와 같은 방식).

export const SEASON_OFF_KEY = 'season.xmas.off';

const SEASON_MONTH = 12;
const SEASON_LAST_DAY = 26;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

export type SeasonStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export type SeasonRoot = Pick<Element, 'setAttribute' | 'removeAttribute'>;

function defaultStorage(): SeasonStorage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

/** 기기 시간대와 무관하게 한국 날짜로 판정한다. */
export function isChristmasSeason(now: Date = new Date()): boolean {
  const kst = new Date(now.getTime() + KST_OFFSET_MS);
  return kst.getUTCMonth() + 1 === SEASON_MONTH && kst.getUTCDate() <= SEASON_LAST_DAY;
}

export function loadDecorOff(storage: SeasonStorage | undefined = defaultStorage()): boolean {
  try {
    return storage?.getItem(SEASON_OFF_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveDecorOff(off: boolean, storage: SeasonStorage | undefined = defaultStorage()): void {
  try {
    if (off) storage?.setItem(SEASON_OFF_KEY, '1');
    else storage?.removeItem(SEASON_OFF_KEY);
  } catch {
    // 저장에 실패해도 지금 화면의 켜고 끄기는 그대로 유효하다.
  }
}

/** `<html data-season>` 을 갱신한다. 살 때/팔 때 색을 정하는 `data-theme` 과는 별개 속성이다. */
export function applySeason(on: boolean, root: SeasonRoot = document.documentElement): void {
  if (on) root.setAttribute('data-season', 'xmas');
  else root.removeAttribute('data-season');
}
