import { describe, expect, it } from 'vitest';
import { applySeason, isChristmasSeason, loadDecorOff, saveDecorOff, SEASON_OFF_KEY } from './season';

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v); },
    removeItem: (k: string) => { data.delete(k); },
  };
}

const brokenStorage = {
  getItem: () => { throw new Error('blocked'); },
  setItem: () => { throw new Error('blocked'); },
  removeItem: () => { throw new Error('blocked'); },
};

function fakeRoot() {
  const attrs = new Map<string, string>();
  return {
    attrs,
    setAttribute: (k: string, v: string) => { attrs.set(k, v); },
    removeAttribute: (k: string) => { attrs.delete(k); },
  };
}

describe('isChristmasSeason (한국 시간 12월 1일 0시 ~ 26일 끝)', () => {
  it.each([
    ['2026-12-24T20:00:00+09:00', true],
    ['2026-12-26T23:59:59+09:00', true],
    ['2026-12-27T00:00:00+09:00', false],
    ['2026-11-30T23:59:59+09:00', false],
    ['2027-12-01T00:00:00+09:00', true],
    ['2027-01-10T12:00:00+09:00', false],
  ])('%s → %s', (iso, expected) => {
    expect(isChristmasSeason(new Date(iso))).toBe(expected);
  });
});

describe('장식 끄기 저장', () => {
  it('저장한 적이 없으면 켜진 상태다', () => {
    expect(loadDecorOff(fakeStorage())).toBe(false);
  });

  it('끄면 저장되고 다시 켜면 지워진다', () => {
    const storage = fakeStorage();
    saveDecorOff(true, storage);
    expect(storage.getItem(SEASON_OFF_KEY)).toBe('1');
    expect(loadDecorOff(storage)).toBe(true);
    saveDecorOff(false, storage);
    expect(loadDecorOff(storage)).toBe(false);
  });

  it('저장소가 막혀 있어도 오류를 내지 않는다', () => {
    expect(loadDecorOff(brokenStorage)).toBe(false);
    expect(() => saveDecorOff(true, brokenStorage)).not.toThrow();
  });
});

describe('applySeason', () => {
  it('켜면 data-season="xmas" 를 붙이고 끄면 뗀다', () => {
    const root = fakeRoot();
    applySeason(true, root);
    expect(root.attrs.get('data-season')).toBe('xmas');
    applySeason(false, root);
    expect(root.attrs.has('data-season')).toBe(false);
  });
});
