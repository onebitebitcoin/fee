// 비트코인 기상도 페이지(/weather). 위쪽은 하늘과 날씨를 정한 지표 그래프, 아래쪽은 날짜별 날씨 달력(월별 — 기본 / 올해 12달).
// 달력 날짜를 누르면 위쪽 하늘과 그래프가 그날(가장 궂었던 시각) 것으로 바뀌고, '지금 날씨 보기'로 돌아온다.
// 판정 기준과 그래프 계산 방식은 물음표 버튼을 눌러야 펼쳐진다.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowCounterClockwise, CaretLeft, CaretRight } from '@phosphor-icons/react';
import { BoardLayout } from '../board/BoardLayout';
import type { BtcWeatherResponse, WeatherInputs, WeatherKey } from '../../types';
import { HelpSection } from './HelpToggle';
import { useBtcWeather } from './WeatherBanner';
import { IndicatorNumbers, WeatherIndicators } from './WeatherIndicators';
import { WEATHER_ICON, WEATHER_NAME_CLASS, WeatherSky } from './WeatherSky';
import { kstToday, monthGrid, shiftMonth, WEATHER_META, WEATHER_ORDER, WEATHER_RULES } from './weather';

const DOW = ['일', '월', '화', '수', '목', '금', '토'];

/** 위쪽 영역에 그릴 내용: 지금 날씨, 또는 달력에서 고른 날짜. 제목에 판정 시각은 붙이지 않고, 갱신이 늦을 때만 '갱신 지연'을 알린다. */
interface View { key: WeatherKey; title: string; stale: boolean; inputs: WeatherInputs | null }

function viewOf(data: BtcWeatherResponse, picked: string | null): View {
  if (!picked) return { key: data.key, title: '지금 비트코인 날씨', stale: data.stale, inputs: data.inputs };
  const [, m, d] = picked.split('-').map(Number);
  return { key: data.daily[picked], title: `${m}월 ${d}일 비트코인 날씨`, stale: false, inputs: data.daily_detail?.[picked] ?? null };
}

export default function WeatherPage() {
  const navigate = useNavigate();
  const { data, error } = useBtcWeather();
  const [picked, setPicked] = useState<string | null>(null);
  const pick = (date: string | null) => {
    setPicked(cur => (cur === date ? null : date));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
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
          <WeatherSummary view={viewOf(data, picked && data.daily[picked] ? picked : null)} onReset={picked ? () => pick(null) : null} />
          <WeatherCalendar daily={data.daily} picked={picked} onPick={pick} />
        </>
      )}
    </BoardLayout>
  );
}

function WeatherSummary({ view, onReset }: { view: View; onReset: (() => void) | null }) {
  const Icon = WEATHER_ICON[view.key];
  return (
    <section className="ios-card rounded-2xl overflow-hidden" aria-label={view.title} aria-live="polite">
      <WeatherSky key={view.key} kind={view.key} height={112}>
        {/* 글자 묶음을 위아래 가운데에 두어 위·아래 여백을 같게 한다 */}
        <div className="h-full px-5 flex flex-col justify-center">
          {/* '지금 날씨 보기'는 제목 줄 오른쪽에 두어, 날씨 이름('구름 조금' 등)이 줄바꿈되지 않게 한다 */}
          <div className="flex items-center justify-between gap-2 min-h-7">
            <p className="text-xs font-semibold opacity-85 num whitespace-nowrap">{view.title}{view.stale && ' · 갱신 지연'}</p>
            {onReset && (
              <button type="button" onClick={onReset}
                className="flex items-center gap-1 min-h-7 -my-1 px-2.5 rounded-full bg-black/25 text-white text-[11px] font-semibold whitespace-nowrap">
                <ArrowCounterClockwise className="w-3.5 h-3.5" weight="bold" />지금 날씨 보기
              </button>
            )}
          </div>
          <div className="flex items-center gap-2.5 mt-1">
            <Icon className="w-10 h-10 flex-shrink-0" weight="bold" />
            <span className={WEATHER_NAME_CLASS}>{WEATHER_META[view.key].name}</span>
          </div>
        </div>
      </WeatherSky>
      <div className="px-4 py-3">
        <HelpSection
          heading={<h2 className="text-xs font-bold text-label-primary">날씨를 정한 지표</h2>}
          helpLabel="날씨 판정 기준과 지표 계산 방식 보기"
          help={<RulesHelp inputs={view.inputs} />}
        >
          <div className="mt-3">
            {view.inputs ? <WeatherIndicators inputs={view.inputs} /> : <p className="text-[11px] text-label-tertiary">이 날짜는 지표 기록이 없습니다.</p>}
          </div>
        </HelpSection>
      </div>
    </section>
  );
}

function RulesHelp({ inputs }: { inputs: WeatherInputs | null }) {
  return (
    <div className="space-y-2.5">
      {inputs && (
        <div>
          <p className="font-bold text-label-primary mb-1">숫자로 보기</p>
          <IndicatorNumbers inputs={inputs} />
        </div>
      )}
      <ul className="space-y-1.5">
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
      <p>매시간 최근 24시간 자료로 다시 판정합니다. 같은 판정이 두 번 이어져야 한 단계씩 바뀌고, 1시간 -5% 또는 24시간 -10% 같은 급락은 바로 반영합니다.</p>
      <ul className="space-y-1.5 list-disc pl-4">
        <li><b className="text-label-primary">분위기 막대</b>: 길이는 긍정(초록)과 부정(빨강) 비율이고, 중립 글은 비율에서 뺍니다. 진할수록 평소보다 글이 많다(활성도가 높다)는 뜻입니다.</li>
        <li><b className="text-label-primary">뉴스</b>: 최근 24시간 수집한 비트코인 기사·트윗. 활성도는 지난 7일 하루 평균과 비교합니다. 분류된 글이 30건보다 적으면 판정에 쓰지 않습니다.</li>
        <li><b className="text-label-primary">커뮤니티</b>: 네이버 비트코인 카페 3곳과 디시 비트코인 갤러리. 4시간마다 글 수를 세고 AI 로 글 분위기를 분류합니다.</li>
        <li><b className="text-label-primary">코인니스 독자 투표</b>: 코인니스 속보에 독자가 누른 상승·하락 투표(최근 24시간). 독자 투표는 평소에도 상승 쪽이 많아서, 지난 7일 평소 하락 비율보다 얼마나 많은지로 판정에 넣습니다. 평소와 같으면 중간값 35%이고, 평소보다 1%p 많을 때마다 2%p 올립니다. 기록이 하루치 쌓이기 전에는 판정에 쓰지 않습니다.</li>
        <li><b className="text-label-primary">부정 비율</b>: 뉴스와 커뮤니티 부정 비율을 같은 비중으로 평균해 날씨 판정에 씁니다. 한쪽 자료가 없으면 다른 쪽 값만 씁니다.</li>
        <li><b className="text-label-primary">가격</b>: 바이낸스 1시간봉으로 잰 24시간 변화율. 점선은 날씨가 바뀌는 기준(-7% 뇌우, -3% 비, +5% 맑음)입니다.</li>
      </ul>
    </div>
  );
}

type CalendarMode = 'year' | 'month';

/** 날짜별 날씨 달력. '월별'(기본)은 한 달 큰 달력, '올해'는 1~12월 작은 달력 12개. 날짜를 누르면 위쪽 영역이 그날 것으로 바뀐다. */
function WeatherCalendar({ daily, picked, onPick }: { daily: BtcWeatherResponse['daily']; picked: string | null; onPick: (date: string) => void }) {
  const today = kstToday();
  const [mode, setMode] = useState<CalendarMode>('month');
  const [ym, setYm] = useState(() => ({ year: +today.slice(0, 4), month: +today.slice(5, 7) }));
  const go = (delta: number) => setYm(cur => (mode === 'year' ? { ...cur, year: cur.year + delta } : shiftMonth(cur.year, cur.month, delta)));
  const openMonth = (month: number) => { setYm(cur => ({ ...cur, month })); setMode('month'); };
  return (
    <section className="ios-card rounded-2xl px-3 pt-2 pb-3" aria-label="날짜별 비트코인 날씨">
      <div className="flex items-center justify-between">
        <button type="button" onClick={() => go(-1)} aria-label={mode === 'year' ? '이전 해' : '이전 달'} className="w-11 h-11 flex items-center justify-center text-label-secondary">
          <CaretLeft className="w-4 h-4" weight="bold" />
        </button>
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-bold text-label-primary num">{ym.year}년{mode === 'month' && ` ${ym.month}월`}</h2>
          <div className="seg-ctrl grid grid-cols-2 text-[11px]" role="group" aria-label="달력 보기 방식">
            {(['month', 'year'] as const).map(m => (
              <button key={m} type="button" onClick={() => setMode(m)} aria-pressed={mode === m}
                className={`px-2.5 py-1 rounded-[7px] font-semibold ${mode === m ? 'bg-sys-card text-label-primary shadow-card' : 'text-label-tertiary'}`}>
                {m === 'year' ? '올해' : '월별'}
              </button>
            ))}
          </div>
        </div>
        <button type="button" onClick={() => go(1)} aria-label={mode === 'year' ? '다음 해' : '다음 달'} className="w-11 h-11 flex items-center justify-center text-label-secondary">
          <CaretRight className="w-4 h-4" weight="bold" />
        </button>
      </div>
      {mode === 'year'
        ? <YearView year={ym.year} daily={daily} picked={picked} onPick={onPick} onOpenMonth={openMonth} today={today} />
        : <MonthView year={ym.year} month={ym.month} daily={daily} picked={picked} onPick={onPick} today={today} />}
    </section>
  );
}

interface DayGridProps { daily: BtcWeatherResponse['daily']; picked: string | null; onPick: (date: string) => void; today: string }

/** 1~12월 작은 달력. 칸 색이 그날 날씨이고, 달 이름을 누르면 그 달 큰 달력으로 간다. */
function YearView({ year, onOpenMonth, ...grid }: DayGridProps & { year: number; onOpenMonth: (month: number) => void }) {
  return (
    <>
      <div className="grid grid-cols-3 sm:grid-cols-4 gap-x-3 gap-y-3 mt-1 px-1">
        {Array.from({ length: 12 }, (_, i) => i + 1).map(month => (
          <div key={month}>
            <button type="button" onClick={() => onOpenMonth(month)} className="text-[11px] font-bold text-label-secondary mb-1 num hover:text-label-primary">
              {month}월
            </button>
            <div className="grid grid-cols-7 gap-[2px]">
              {monthGrid(year, month).flat().map(cell => {
                const key = cell.inMonth ? grid.daily[cell.date] : undefined;
                const ring = cell.date === grid.today ? 'ring-1 ring-acc-brand' : grid.picked === cell.date ? 'ring-1 ring-label-primary' : '';
                if (!key) {
                  return <span key={cell.date} className={`aspect-square rounded-[2px] ${cell.inMonth ? 'bg-fill-primary' : ''} ${ring}`} />;
                }
                return (
                  <button key={cell.date} type="button" onClick={() => grid.onPick(cell.date)} aria-pressed={grid.picked === cell.date}
                    aria-label={`${cell.date} ${WEATHER_META[key].name}`} title={`${cell.date} ${WEATHER_META[key].name}`}
                    className={`aspect-square rounded-[2px] ${ring}`} style={{ backgroundColor: WEATHER_META[key].swatch }} />
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-3 gap-y-1 mt-3 px-1 text-[10px] text-label-secondary" aria-label="색 설명">
        {WEATHER_ORDER.map(k => (
          <li key={k} className="flex items-center gap-1 whitespace-nowrap">
            <span className="w-2.5 h-2.5 rounded-[2px]" style={{ backgroundColor: WEATHER_META[k].swatch }} />{WEATHER_META[k].name}
          </li>
        ))}
      </ul>
    </>
  );
}

function MonthView({ year, month, ...grid }: DayGridProps & { year: number; month: number }) {
  const { daily, picked, onPick, today } = grid;
  return (
    <>
      <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-label-tertiary mb-1">
        {DOW.map(d => <span key={d}>{d}</span>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {monthGrid(year, month).flat().map(cell => {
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
            <button key={cell.date} type="button" onClick={() => onPick(cell.date)} aria-pressed={picked === cell.date}
              aria-label={`${cell.date} ${WEATHER_META[key].name}, 위에서 그날 지표 보기`}
              className={`${base} ${picked === cell.date ? 'outline outline-2 outline-offset-1 outline-label-primary' : ''}`}
              style={{ backgroundColor: WEATHER_META[key].swatch, color: WEATHER_META[key].ink }}>
              {inner}
            </button>
          );
        })}
      </div>
    </>
  );
}
