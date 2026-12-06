// 날씨에 맞춰 움직이는 하늘. 첫 화면 배너와 기상도 페이지 맨 위에서 함께 쓴다.
// 움직임은 index.css 의 wx-* 키프레임이고, 기기의 '동작 줄이기' 설정이 켜져 있으면 멈춘다(.wx-sky).
import type { ReactNode } from 'react';
import { Cloud, CloudLightning, CloudRain, CloudSun, Sun, Wind, type Icon } from '@phosphor-icons/react';
import type { WeatherKey } from '../../types';
import { skyEffects, WEATHER_META } from './weather';

export const WEATHER_ICON: Record<WeatherKey, Icon> = {
  clear: Sun, partly: CloudSun, cloudy: Cloud, rain: CloudRain, thunder: CloudLightning, storm: Wind,
};

interface WeatherSkyProps {
  kind: WeatherKey;
  /** 하늘 높이(px). 효과 요소 배치에 쓴다 */
  height: number;
  className?: string;
  children?: ReactNode;
}

export function WeatherSky({ kind, height, className = '', children }: WeatherSkyProps) {
  const m = WEATHER_META[kind];
  const fx = skyEffects(kind, height);
  const dropColor = m.ink === '#F5F0E8' ? 'rgba(200,215,235,.75)' : 'rgba(70,95,130,.55)';
  return (
    <div
      className={`wx-sky relative overflow-hidden ${className}`}
      style={{ height, backgroundColor: m.sky, color: m.ink, transition: 'background-color 1.2s ease, color 1.2s ease' }}
    >
      {m.sun && (
        <div aria-hidden className="absolute w-[200px] h-[200px]" style={{ top: kind === 'clear' ? -40 : -60, right: kind === 'clear' ? -40 : -20 }}>
          <div className="absolute inset-0 rounded-full" style={{
            background: 'repeating-conic-gradient(rgba(255,226,150,.55) 0 7deg, rgba(255,226,150,0) 7deg 30deg)',
            WebkitMaskImage: 'radial-gradient(circle, #000 30%, transparent 70%)', maskImage: 'radial-gradient(circle, #000 30%, transparent 70%)',
            animation: 'wx-spin 28s linear infinite',
          }} />
          <div className="absolute left-[60px] top-[60px] w-20 h-20 rounded-full" style={{
            background: '#FFD98A', boxShadow: '0 0 40px 14px rgba(255,205,110,.7)', animation: 'wx-glow 4s ease-in-out infinite',
          }} />
        </div>
      )}
      {fx.sparkles.map((s, i) => (
        <span key={`s${i}`} aria-hidden className="absolute w-[5px] h-[5px] rounded-full bg-[#FFF4D6]"
          style={{ left: s.left, top: s.top, animation: `wx-float ${s.dur} ease-in ${s.delay} infinite` }} />
      ))}
      {fx.clouds.map((c, i) => (
        <div key={`c${i}`} aria-hidden className="absolute" style={{ top: c.top, animation: `wx-drift ${c.dur} linear ${c.delay} infinite` }}>
          <div className="w-16 h-16 rounded-full" style={{
            background: m.cloudColor, opacity: c.opacity, transform: `scale(${c.scale})`,
            boxShadow: `44px 12px 0 -6px ${m.cloudColor}, -38px 14px 0 -10px ${m.cloudColor}, 82px 20px 0 -14px ${m.cloudColor}`,
          }} />
        </div>
      ))}
      {fx.winds.map((w, i) => (
        <span key={`w${i}`} aria-hidden className="absolute h-0.5 rounded-full bg-white/45"
          style={{ top: w.top, width: w.len, animation: `wx-wind ${w.dur} linear ${w.delay} infinite` }} />
      ))}
      {fx.drops.length > 0 && (
        <div aria-hidden className="absolute top-0 -left-1/4 w-[150%] h-full pointer-events-none" style={{ transform: `rotate(${m.tilt}deg)` }}>
          {fx.drops.map((d, i) => (
            <span key={`d${i}`} className="absolute w-0.5 rounded-full" style={{
              left: d.left, height: d.len, background: `linear-gradient(to bottom, rgba(90,110,140,0), ${dropColor})`,
              animation: `wx-rain ${d.dur} linear ${d.delay} infinite`,
            }} />
          ))}
        </div>
      )}
      {m.flash && (
        <>
          <div aria-hidden className="absolute inset-0 bg-[#FFFDF4] pointer-events-none opacity-0" style={{ animation: `wx-flash ${m.flash} linear infinite` }} />
          <svg aria-hidden width="56" height="120" viewBox="0 0 70 150" className="absolute left-[55%] top-2 opacity-0" style={{ animation: `wx-flash ${m.flash} linear infinite` }}>
            <path d="M40 0 18 70h20L22 150 60 55H38L52 0z" fill="#FFF6C8" />
          </svg>
        </>
      )}
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
}

/** 하늘 위 큰 날씨 이름. '구름 조금'이 좁은 휴대폰에서도 한 줄에 들어가도록 화면 폭에 맞춰 30~40px 사이로 줄인다. */
export const WEATHER_NAME_CLASS = 'text-[clamp(30px,10vw,40px)] font-black tracking-tight leading-none whitespace-nowrap';
