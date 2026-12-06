import { describe, expect, it } from 'vitest';
import { isActive, MENU_ITEMS } from './AppMenu';

describe('AppMenu', () => {
  it('기상도와 수수료 계산기 메뉴가 있다', () => {
    expect(MENU_ITEMS.map(m => m.to)).toEqual(['/', '/calculator', '/weather', '/services', '/board']);
  });

  it('홈은 정확히 같을 때만, 나머지는 하위 주소까지 지금 메뉴로 본다', () => {
    expect(isActive('/', '/')).toBe(true);
    expect(isActive('/', '/weather')).toBe(false);
    expect(isActive('/board', '/board/3')).toBe(true);
    expect(isActive('/board', '/boards')).toBe(false);
  });
});
