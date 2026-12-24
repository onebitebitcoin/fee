// 상단 메뉴. 넓은 화면(sm 이상)은 헤더에 바로 펼쳐 두고, 휴대폰은 석 줄(햄버거) 버튼을 눌러 펼친다.
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Calculator, ClipboardText, CloudSun, House, List, ListMagnifyingGlass, Snowflake, X, type Icon } from '@phosphor-icons/react';
import { setDecor, useSeason } from '../lib/useSeason';

export interface MenuItem { to: string; label: string; icon: Icon }

export const MENU_ITEMS: MenuItem[] = [
  { to: '/', label: '홈', icon: House },
  { to: '/calculator', label: '수수료 계산기', icon: Calculator },
  { to: '/weather', label: '기상도', icon: CloudSun },
  { to: '/services', label: '서비스', icon: ListMagnifyingGlass },
  { to: '/board', label: '게시판', icon: ClipboardText },
];

/** 지금 주소에 해당하는 메뉴. 홈('/')은 정확히 같을 때만, 나머지는 하위 주소(/board/3)도 포함한다. */
export function isActive(to: string, pathname: string): boolean {
  return to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`);
}

// 메뉴 패널은 헤더(z-30) 쌓임 맥락 안에 그려지므로, 헤더가 본문 z-10 요소(기상도 하늘 글자 등)보다 위에 있어야 가려지지 않는다
// 석 줄 버튼은 누르는 영역(44px)을 지키되 -my-2 로 헤더 높이를 늘리지 않는다
export function AppMenu() {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const season = useSeason();
  const decorOn = season === 'on';
  const decorLabel = decorOn ? '장식 끄기' : '장식 켜기';

  useEffect(() => { setOpen(false); }, [pathname]);

  return (
    <nav aria-label="주 메뉴" className="relative">
      <ul className="hidden sm:flex items-center gap-3">
        {MENU_ITEMS.map(({ to, label, icon: ItemIcon }) => (
          <li key={to}>
            <Link to={to} aria-current={isActive(to, pathname) ? 'page' : undefined}
              className={`flex items-center gap-1 text-xs font-medium transition-colors ${isActive(to, pathname) ? 'text-label-primary' : 'text-label-tertiary hover:text-label-secondary'}`}>
              <ItemIcon className="w-3.5 h-3.5" />
              {label}
            </Link>
          </li>
        ))}
        {season !== 'none' && (
          <li>
            <button type="button" onClick={() => setDecor(!decorOn)} aria-label={`크리스마스 ${decorLabel}`} title={decorLabel}
              className="p-1 -m-1 text-label-tertiary hover:text-label-secondary transition-colors">
              <Snowflake className="w-3.5 h-3.5" weight={decorOn ? 'bold' : 'regular'} />
            </button>
          </li>
        )}
      </ul>

      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        aria-controls="app-menu-panel"
        aria-label={open ? '메뉴 닫기' : '메뉴 열기'}
        className="sm:hidden w-11 h-11 -mr-2.5 -my-2 flex items-center justify-center text-label-secondary"
      >
        {open ? <X className="w-5 h-5" weight="bold" /> : <List className="w-5 h-5" weight="bold" />}
      </button>

      {open && (
        <>
          <button type="button" aria-label="메뉴 닫기" tabIndex={-1} onClick={() => setOpen(false)}
            className="sm:hidden fixed inset-0 z-30 bg-black/10 cursor-default" />
          <ul id="app-menu-panel" className="sm:hidden absolute right-0 top-full mt-1.5 z-40 w-52 ios-card rounded-2xl py-1.5 shadow-lg">
            {MENU_ITEMS.map(({ to, label, icon: ItemIcon }) => (
              <li key={to}>
                <Link to={to} aria-current={isActive(to, pathname) ? 'page' : undefined}
                  className={`flex items-center gap-3 px-4 min-h-11 text-sm ${isActive(to, pathname) ? 'font-bold text-acc-brand' : 'font-medium text-label-primary'}`}>
                  <ItemIcon className="w-4 h-4" weight={isActive(to, pathname) ? 'bold' : 'regular'} />
                  {label}
                </Link>
              </li>
            ))}
            {season !== 'none' && (
              <li>
                <button type="button" onClick={() => { setDecor(!decorOn); setOpen(false); }} aria-label={`크리스마스 ${decorLabel}`}
                  className="w-full flex items-center gap-3 px-4 min-h-11 text-sm font-medium text-label-primary">
                  <Snowflake className="w-4 h-4" />
                  {decorLabel}
                </button>
              </li>
            )}
          </ul>
        </>
      )}
    </nav>
  );
}
