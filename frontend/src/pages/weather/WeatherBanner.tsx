// 첫 화면 맨 위 비트코인 기상도 배너. 누르면 기상도 페이지(/weather)로 간다.
// 판정 파일은 서버 호스트 타이머가 매시간 쓰므로 10분마다 다시 읽는다.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CaretRight } from '@phosphor-icons/react';
import { api } from '../../lib/api';
import type { BtcWeatherResponse } from '../../types';
import { WEATHER_ICON, WeatherSky } from './WeatherSky';

const REFRESH_MS = 10 * 60 * 1000;

export function useBtcWeather(): { data: BtcWeatherResponse | null; error: string | null } {
  const [data, setData] = useState<BtcWeatherResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => api.getBtcWeather()
      .then(d => { if (alive) { setData(d); setError(null); } })
      .catch((e: Error) => { if (alive) setError(e.message); });
    load();
    const id = setInterval(load, REFRESH_MS);
    return () => { alive = false; clearInterval(id); };
  }, []);
  return { data, error };
}

export function WeatherBanner() {
  const { data, error } = useBtcWeather();
  if (!data) {
    return (
      <div className="ios-card rounded-2xl px-4 py-3">
        <p className={`text-[11px] text-center ${error ? 'text-acc-red' : 'text-label-tertiary'}`}>
          {error ? `비트코인 기상도를 불러오지 못했습니다: ${error}` : '비트코인 기상도 불러오는 중…'}
        </p>
      </div>
    );
  }
  const Icon = WEATHER_ICON[data.key];
  return (
    <Link to="/weather" className="block rounded-2xl overflow-hidden shadow-sm" aria-label={`비트코인 기상도 ${data.name}, 자세히 보기`}>
      <WeatherSky kind={data.key} height={132}>
        <div className="h-full px-4 py-3 flex flex-col justify-between">
          <div className="flex items-center justify-between text-[11px] font-semibold opacity-85">
            <span>오늘의 비트코인 기상도</span>
            <span className="flex items-center gap-0.5">달력 보기<CaretRight className="w-3 h-3" weight="bold" /></span>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <Icon className="w-8 h-8" weight="bold" />
              <span className="text-[28px] font-black tracking-tight leading-none">{data.name}</span>
              {data.stale && <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-black/25 text-white">갱신 지연</span>}
            </div>
            <p className="text-[12px] font-medium mt-1.5 opacity-90 num">{data.reason}</p>
          </div>
        </div>
      </WeatherSky>
    </Link>
  );
}
