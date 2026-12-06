// 비트코인 기상도 페이지(/weather). 맨 위에 지금 날씨 하늘, 아래에 날짜별 날씨 달력과 판정 기준.
// 달력 칸의 날씨는 그날(한국 시간) 가장 궂었던 날씨다. 기록이 없는 날은 비워 둔다.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CaretLeft, CaretRight } from '@phosphor-icons/react';
import { BoardLayout } from '../board/BoardLayout';
import { fmtKstDateTime } from '../explorer/btcStatus';
import type { BtcWeatherResponse } from '../../types';
import { useBtcWeather } from './WeatherBanner';
import { WEATHER_ICON, WeatherSky } from './WeatherSky';
import { kstToday, monthGrid, monthSummary, shiftMonth, WEATHER_META, WEATHER_ORDER, WEATHER_RULES } from './weather';

const DOW = ['일', '월', '화', '수', '목', '금', '토'];

export default function WeatherPage() {
  const navigate = useNavigate();
  const { data, error } = useBtcWeather();
  return (
    <BoardLayout title="비트코인 기상도" onBack={() => navigate('/')}>
      {!data ? (
        <div className="ios-card rounded-2xl px-4 py-6">
          <p className={`text-sm text-center ${error ? 'text-acc-red' : 'text-label-tertiary'}`}>
            {error ? `비트코인 기상도를 불러오지 못했습니다: ${error}` : '비트코인 기상도 불러오는 중…'}
          </p>
        </div>
      ) : (
        <>
          <NowSky data={data} />
          <WeatherCalendar daily={data.daily} />
          <Rules />
        </>
      )}
    </BoardLayout>
  );
}

function NowSky({ data }: { data: BtcWeatherResponse }) {
  const Icon = WEATHER_ICON[data.key];
  return (
    <section className="rounded-2xl overflow-hidden" aria-label="지금 비트코인 날씨">
      <WeatherSky kind={data.key} height={200}>
        <div className="h-full px-5 py-4 flex flex-col justify-end">
          <p className="text-xs font-semibold opacity-85 num">
            지금 비트코인 날씨 · {fmtKstDateTime(data.generated_at)} 판정
            {data.stale && ' · 갱신 지연'}
          </p>
          <div className="flex items-center gap-2.5 mt-1">
            <Icon className="w-10 h-10" weight="bold" />
            <span className="text-[40px] font-black tracking-tight leading-none">{data.name}</span>
          </div>
          <p className="text-[13px] font-medium mt-2 opacity-90 num">{data.reason}</p>
        </div>
      </WeatherSky>
    </section>
  );
}

function WeatherCalendar({ daily }: { daily: BtcWeatherResponse['daily'] }) {
  const today = kstToday();
  const [ym, setYm] = useState(() => ({ year: +today.slice(0, 4), month: +today.slice(5, 7) }));
  const weeks = monthGrid(ym.year, ym.month);
  const summary = monthSummary(daily, ym.year, ym.month);
  const go = (delta: number) => setYm(cur => shiftMonth(cur.year, cur.month, delta));
  return (
    <section className="ios-card rounded-2xl px-3 py-3" aria-label="날짜별 비트코인 날씨">
      <div className="flex items-center justify-between mb-2">
        <button type="button" onClick={() => go(-1)} aria-label="이전 달" className="w-11 h-11 flex items-center justify-center text-label-secondary">
          <CaretLeft className="w-4 h-4" weight="bold" />
        </button>
        <h2 className="text-sm font-bold text-label-primary num">{ym.year}년 {ym.month}월</h2>
        <button type="button" onClick={() => go(1)} aria-label="다음 달" className="w-11 h-11 flex items-center justify-center text-label-secondary">
          <CaretRight className="w-4 h-4" weight="bold" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-label-tertiary mb-1">
        {DOW.map(d => <span key={d}>{d}</span>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {weeks.flat().map(cell => {
          const key = cell.inMonth ? daily[cell.date] : undefined;
          const Icon = key ? WEATHER_ICON[key] : null;
          return (
            <div key={cell.date}
              className={`aspect-square sm:aspect-[4/3] rounded-xl flex flex-col items-center justify-center gap-0.5 ${cell.inMonth ? '' : 'opacity-0'} ${cell.date === today ? 'ring-2 ring-acc-brand' : ''}`}
              style={key ? { backgroundColor: WEATHER_META[key].sky, color: WEATHER_META[key].ink } : undefined}
              title={key ? `${cell.date} ${WEATHER_META[key].name}` : undefined}>
              <span className={`text-[10px] num leading-none ${key ? 'font-semibold' : 'text-label-quaternary'}`}>{cell.day}</span>
              {Icon && <Icon className="w-4 h-4 sm:w-5 sm:h-5" weight="bold" aria-hidden />}
              {key && <span className="hidden sm:block text-[9px] font-semibold leading-none">{WEATHER_META[key].name}</span>}
            </div>
          );
        })}
      </div>
      <p className="text-[11px] text-label-secondary mt-3 px-1">
        {summary.length ? summary.map(s => `${WEATHER_META[s.key].name} ${s.days}일`).join(' · ') : '이 달에는 기록된 날씨가 없습니다.'}
      </p>
    </section>
  );
}

function Rules() {
  return (
    <section className="ios-card rounded-2xl px-4 py-3" aria-label="날씨 판정 기준">
      <h2 className="text-xs font-bold text-label-primary mb-2">날씨는 이렇게 정합니다</h2>
      <ul className="divide-y divide-sys-separator">
        {WEATHER_ORDER.map(k => {
          const Icon = WEATHER_ICON[k];
          return (
            <li key={k} className="flex items-start gap-2.5 py-2">
              <span className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0" style={{ backgroundColor: WEATHER_META[k].sky, color: WEATHER_META[k].ink }}>
                <Icon className="w-4 h-4" weight="bold" aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold text-label-primary">{WEATHER_META[k].name}</p>
                <p className="text-[11px] text-label-secondary leading-snug">{WEATHER_RULES[k]}</p>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="text-[10px] text-label-tertiary mt-2 leading-relaxed">
        매시간 최근 24시간의 가격 변화, 50일 평균 기준 추세, 비트코인 뉴스의 부정 기사 비율, 비트코인 카페·갤러리 글 수로 판정합니다.
        날씨가 들쭉날쭉하지 않도록 같은 판정이 두 번 이어져야 한 단계씩 바뀌고, 1시간 -5% 같은 급락은 바로 반영합니다.
      </p>
    </section>
  );
}
