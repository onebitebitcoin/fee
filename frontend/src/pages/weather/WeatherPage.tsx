// 비트코인 기상도 페이지(/weather). 맨 위에 지금 날씨 하늘, 그 아래 날씨를 정한 지표 그래프, 날짜별 날씨 달력.
// 판정 기준과 그래프 계산 방식은 물음표 버튼을 눌러야 펼쳐진다.
// 달력 칸의 날씨는 그날(한국 시간) 가장 궂었던 날씨이고, 칸을 누르면 그 시각의 지표를 아래에 보여 준다.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CaretLeft, CaretRight } from '@phosphor-icons/react';
import { BoardLayout } from '../board/BoardLayout';
import { fmtKstDateTime } from '../explorer/btcStatus';
import type { BtcWeatherResponse, WeatherDayDetail } from '../../types';
import { HelpSection } from './HelpToggle';
import { useBtcWeather } from './WeatherBanner';
import { WeatherIndicators } from './WeatherIndicators';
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
          <div className="ios-card rounded-2xl px-4 py-3">
            <HelpSection
              heading={<h2 className="text-xs font-bold text-label-primary">날씨를 정한 지표 · 지금</h2>}
              helpLabel="지표 계산 방식 보기"
              help={<IndicatorHelp />}
            >
              <div className="mt-3"><WeatherIndicators inputs={data.inputs} /></div>
            </HelpSection>
          </div>
          <WeatherCalendar daily={data.daily} details={data.daily_detail ?? {}} />
        </>
      )}
    </BoardLayout>
  );
}

function NowSky({ data }: { data: BtcWeatherResponse }) {
  const Icon = WEATHER_ICON[data.key];
  return (
    <section className="ios-card rounded-2xl overflow-hidden" aria-label="지금 비트코인 날씨">
      <WeatherSky kind={data.key} height={180}>
        <div className="h-full px-5 py-4 flex flex-col justify-end">
          <p className="text-xs font-semibold opacity-85 num">
            지금 비트코인 날씨 · {fmtKstDateTime(data.generated_at)} 판정{data.stale && ' · 갱신 지연'}
          </p>
          <div className="flex items-center gap-2.5 mt-1">
            <Icon className="w-10 h-10" weight="bold" />
            <span className="text-[40px] font-black tracking-tight leading-none">{data.name}</span>
          </div>
        </div>
      </WeatherSky>
      <div className="px-4 py-2">
        <HelpSection
          heading={<span className="text-[11px] font-semibold text-label-secondary">날씨는 어떻게 정하나요?</span>}
          helpLabel="날씨 판정 기준 보기"
          help={<RulesHelp />}
        />
      </div>
    </section>
  );
}

function RulesHelp() {
  return (
    <>
      <ul className="space-y-1.5 mb-2">
        {WEATHER_ORDER.map(k => {
          const Icon = WEATHER_ICON[k];
          return (
            <li key={k} className="flex items-start gap-2">
              <span className="w-5 h-5 rounded-md flex items-center justify-center flex-shrink-0" style={{ backgroundColor: WEATHER_META[k].sky, color: WEATHER_META[k].ink }}>
                <Icon className="w-3 h-3" weight="bold" aria-hidden />
              </span>
              <span><b className="text-label-primary">{WEATHER_META[k].name}</b> · {WEATHER_RULES[k]}</span>
            </li>
          );
        })}
      </ul>
      <p>매시간 최근 24시간 자료로 다시 판정합니다. 날씨가 들쭉날쭉하지 않도록 같은 판정이 두 번 이어져야 한 단계씩 바뀌고, 1시간 -5% 또는 24시간 -10% 같은 급락은 바로 반영합니다.</p>
    </>
  );
}

function IndicatorHelp() {
  return (
    <ul className="space-y-1.5 list-disc pl-4">
      <li><b className="text-label-primary">가격</b>: 바이낸스 1시간봉으로 잰 최근 24시간 변화율입니다. 점선은 날씨가 바뀌는 기준(-7% 뇌우, -3% 비, +5% 맑음)입니다. 추세는 가격이 50일 평균 위인지 아래인지와 30일 흐름으로 정합니다.</li>
      <li><b className="text-label-primary">뉴스 분위기</b>: 최근 24시간 수집한 비트코인 기사·트윗 가운데 긍정과 부정으로 분류된 글만 나눠 셉니다. 중립 글은 비율에 넣지 않습니다. 분류된 글이 30건보다 적으면 판정에 쓰지 않습니다.</li>
      <li><b className="text-label-primary">커뮤니티 활성도</b>: 네이버 비트코인 카페 3곳과 디시 비트코인 갤러리의 최근 24시간 글 수를 지난 7일 하루 평균과 비교한 배수입니다. 4시간마다 집계하고, 8시간 넘게 갱신되지 않으면 판정에서 뺍니다.</li>
    </ul>
  );
}

function WeatherCalendar({ daily, details }: { daily: BtcWeatherResponse['daily']; details: Record<string, WeatherDayDetail> }) {
  const today = kstToday();
  const [ym, setYm] = useState(() => ({ year: +today.slice(0, 4), month: +today.slice(5, 7) }));
  const [picked, setPicked] = useState<string | null>(today in daily ? today : null);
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
          const base = `aspect-square sm:aspect-[4/3] rounded-xl flex flex-col items-center justify-center gap-0.5 ${cell.inMonth ? '' : 'opacity-0'} ${cell.date === today ? 'ring-2 ring-acc-brand' : ''}`;
          const inner = (
            <>
              <span className={`text-[10px] num leading-none ${key ? 'font-semibold' : 'text-label-quaternary'}`}>{cell.day}</span>
              {Icon && <Icon className="w-4 h-4 sm:w-5 sm:h-5" weight="bold" aria-hidden />}
              {key && <span className="hidden sm:block text-[9px] font-semibold leading-none">{WEATHER_META[key].name}</span>}
            </>
          );
          if (!key) return <div key={cell.date} className={base}>{inner}</div>;
          return (
            <button key={cell.date} type="button" onClick={() => setPicked(cell.date)} aria-pressed={picked === cell.date}
              aria-label={`${cell.date} ${WEATHER_META[key].name}, 지표 보기`}
              className={`${base} ${picked === cell.date ? 'outline outline-2 outline-offset-1 outline-label-primary' : ''}`}
              style={{ backgroundColor: WEATHER_META[key].sky, color: WEATHER_META[key].ink }}>
              {inner}
            </button>
          );
        })}
      </div>
      <p className="text-[11px] text-label-secondary mt-3 px-1">
        {summary.length ? summary.map(s => `${WEATHER_META[s.key].name} ${s.days}일`).join(' · ') : '이 달에는 기록된 날씨가 없습니다.'}
      </p>
      {picked && daily[picked] && <DayDetail date={picked} weather={daily[picked]} detail={details[picked]} />}
      {!picked && <p className="text-[11px] text-label-tertiary mt-2 px-1">날짜를 누르면 그날 날씨를 정한 지표를 볼 수 있습니다.</p>}
    </section>
  );
}

function DayDetail({ date, weather, detail }: { date: string; weather: WeatherDayDetail['key']; detail?: WeatherDayDetail }) {
  const Icon = WEATHER_ICON[weather];
  const [, m, d] = date.split('-').map(Number);
  return (
    <div className="mt-3 pt-3 border-t border-sys-separator px-1" aria-live="polite">
      <div className="flex items-center gap-2 mb-1">
        <span className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ backgroundColor: WEATHER_META[weather].sky, color: WEATHER_META[weather].ink }}>
          <Icon className="w-5 h-5" weight="bold" aria-hidden />
        </span>
        <div>
          <p className="text-sm font-bold text-label-primary">{m}월 {d}일 · {WEATHER_META[weather].name}</p>
          <p className="text-[10px] text-label-tertiary num">
            {!detail ? '이 날짜는 지표 기록이 없습니다'
              : detail.at ? `그날 가장 궂었던 ${fmtKstDateTime(detail.at).split(' ')[1]} 판정 기준`
                : '하루 종가 기준 (지난 날짜라 커뮤니티 자료 없음)'}
          </p>
        </div>
      </div>
      {detail && <div className="mt-3"><WeatherIndicators inputs={detail} /></div>}
    </div>
  );
}
