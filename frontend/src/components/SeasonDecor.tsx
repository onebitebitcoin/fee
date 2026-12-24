// 크리스마스 장식(12월 1~26일). 헤더 바로 아래의 전구 줄과 카드 뒤로 내리는 눈, 로고의 산타 모자.
// 눈은 부모(`isolate`)의 배경과 본문 사이(z-index -1)에 있어 숫자와 버튼을 가리지 않는다.
// 카드 위에 쌓인 눈은 index.css 의 `.snow-cap` 이다.
import type { CSSProperties } from 'react';
import { useSeason } from '../lib/useSeason';

const FLAKE_COUNT = 32;
const FLAKE_SIZES = [3, 4, 5, 7];

// 서로 다른 소수를 곱해 위치와 속도를 고르게 흩는다(렌더마다 같은 값이라 눈이 튀지 않는다).
const FLAKES: CSSProperties[] = Array.from({ length: FLAKE_COUNT }, (_, i) => {
  const size = FLAKE_SIZES[i % FLAKE_SIZES.length];
  const duration = 11 + ((i * 7) % 9);
  return {
    left: `${(i * 37 + 3) % 100}%`,
    width: size,
    height: size,
    animationDuration: `${duration}s`,
    animationDelay: `-${(i * 5) % duration}s`,
    '--rest-y': `${(i * 53 + 8) % 100}vh`,
  } as CSSProperties;
});

export function SeasonDecor() {
  if (useSeason() !== 'on') return null;
  return (
    <>
      <div aria-hidden className="season-lights" />
      <div aria-hidden className="season-snow">
        {FLAKES.map((style, i) => <span key={i} style={style} />)}
      </div>
    </>
  );
}

/** 로고 왼쪽 위에 걸치는 산타 모자. 부모가 `relative` 여야 한다. */
export function SantaHat() {
  if (useSeason() !== 'on') return null;
  return (
    <svg aria-hidden width="26" height="20" viewBox="0 0 26 20" className="absolute -left-[7px] -top-[11px] pointer-events-none">
      <path d="M4 15C5 6 12 1 21 4C23 5 24 8 23 11C20 8 18 9 19 15Z" fill="#C62B34" />
      <rect x="2" y="13" width="19" height="5" rx="2.5" fill="#FFFFFF" stroke="#D9D2C8" strokeWidth="0.6" />
      <circle cx="23" cy="12" r="2.8" fill="#FFFFFF" stroke="#D9D2C8" strokeWidth="0.6" />
    </svg>
  );
}
