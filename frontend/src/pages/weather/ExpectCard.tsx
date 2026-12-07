// 기상도 페이지의 '시장 기대감' 카드. 사람들이 비트코인이 오른다고 보는지 내린다고 보는지를 막대와 7일 추이 선으로 보여 준다.
// 오른다 = CoinGecko '오늘 비트코인 기분' 상승 투표 + 바이낸스·바이빗·OKX 선물 롱 계정 비율(돈을 건 투표)의 평균.
// 날씨 판정에는 쓰지 않는다. 이 값들은 평소에도 오른다 쪽(70% 안팎)으로 치우쳐 있어서, 수준보다 움직임을 보는 용도다.
import type { ExpectPoint, WeatherInputs } from '../../types';
import { fmtHourKst } from '../explorer/marketOverview';
import { HelpSection } from './HelpToggle';
import { expectScale } from './weather';

const pct = (v: number | null | undefined) => (v == null ? '-' : `${v.toFixed(0)}%`);

interface ExpectCardProps { inputs: WeatherInputs; history: ExpectPoint[] }

export function ExpectCard({ inputs, history }: ExpectCardProps) {
  const up = inputs.expect_up_pct;
  return (
    <section className="ios-card rounded-2xl px-4 py-3" aria-label="시장 기대감">
      <HelpSection
        heading={
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-xs font-bold text-label-primary">시장 기대감</h2>
            {up != null && <span className="text-[13px] font-bold num text-acc-green">오른다 {up.toFixed(0)}%</span>}
          </div>
        }
        helpLabel="시장 기대감 계산 방식 보기"
        help={<ExpectHelp inputs={inputs} />}
      >
        {up == null ? (
          <p className="mt-2 text-[11px] text-label-tertiary">기대감 자료를 아직 받지 못했습니다.</p>
        ) : (
          <div className="mt-2">
            <div className="relative flex h-3 rounded-full overflow-hidden bg-fill-primary mb-1"
              role="img" aria-label={`오른다 ${up.toFixed(0)}%, 내린다 ${(100 - up).toFixed(0)}%`}>
              <span className="bg-acc-green" style={{ width: `${up}%` }} />
              <span className="bg-acc-red" style={{ width: `${100 - up}%` }} />
              <span className="absolute -top-0.5 -bottom-0.5 left-1/2 border-l-2 border-sys-card" />
            </div>
            <div className="flex justify-between text-[10px] num font-semibold">
              <span className="text-acc-green">오른다 {up.toFixed(0)}%</span>
              <span className="text-acc-red">내린다 {(100 - up).toFixed(0)}%</span>
            </div>
          </div>
        )}
        <ExpectChart history={history} />
      </HelpSection>
    </section>
  );
}

function ExpectChart({ history }: { history: ExpectPoint[] }) {
  if (history.length < 2) return <p className="mt-3 text-[11px] text-label-tertiary">추이 기록을 모으는 중입니다.</p>;
  const W = 300, H = 72;
  const { lo, hi, ys } = expectScale(history.map(p => p.up));
  const pts = ys.map((y, i) => `${((i / (ys.length - 1)) * (W - 4) + 2).toFixed(1)},${(y * (H - 6) + 3).toFixed(1)}`);
  const [lx, ly] = pts[pts.length - 1].split(',');
  const color = 'rgb(var(--acc-green))';
  const first = history[0], last = history[history.length - 1];
  return (
    <div className="mt-3">
      <div className="flex items-baseline justify-between mb-1">
        <p className="text-[10px] text-label-tertiary">오른다 비율 추이 (최근 7일)</p>
        <p className="text-[10px] text-label-tertiary num">{pct(first.up)} → {pct(last.up)}</p>
      </div>
      <div className="flex gap-1.5">
        <svg viewBox={`0 0 ${W} ${H}`} className="flex-1 min-w-0 h-[72px]" preserveAspectRatio="none" role="img"
          aria-label={`오른다 비율 추이: ${pct(first.up)}에서 ${pct(last.up)}`}>
          <defs>
            <linearGradient id="expect-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={color} stopOpacity="0.22" />
              <stop offset="1" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>
          <polygon points={`2,${H} ${pts.join(' ')} ${W - 2},${H}`} fill="url(#expect-fill)" />
          <polyline points={pts.join(' ')} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          <circle cx={lx} cy={ly} r="2.5" fill={color} />
        </svg>
        <div className="flex flex-col justify-between text-[9px] text-label-quaternary num">
          <span>{hi}%</span>
          <span>{lo}%</span>
        </div>
      </div>
      <div className="flex justify-between text-[9px] text-label-quaternary num mt-0.5 pr-6">
        <span>{fmtHourKst(first.t)}</span>
        <span>{fmtHourKst(last.t)}</span>
      </div>
    </div>
  );
}

function ExpectHelp({ inputs }: { inputs: WeatherInputs }) {
  const rows: [string, string][] = [
    ['CoinGecko 투표 · 오른다', pct(inputs.expect_vote_up_pct)],
    ['바이낸스 선물 · 롱 계정', pct(inputs.expect_binance_long_pct)],
    ['바이빗 선물 · 롱 계정', pct(inputs.expect_bybit_long_pct)],
    ['OKX 선물 · 롱 계정', pct(inputs.expect_okx_long_pct)],
  ];
  return (
    <div className="space-y-2">
      <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 num">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt>{k}</dt>
            <dd className="text-right font-semibold text-label-primary">{v}</dd>
          </div>
        ))}
      </dl>
      <p>CoinGecko '오늘 비트코인 기분' 투표에서 오른다를 누른 비율과, 선물 거래소 세 곳에서 롱(오른다에 돈을 건) 계정 비율을 같은 비중으로 평균합니다. 매시간 다시 잽니다.</p>
      <p>이 값은 날씨 판정에 넣지 않습니다. 투표와 롱 비율은 평소에도 오른다 쪽이 70% 안팎이라, 높고 낮음보다 며칠 사이에 어느 쪽으로 움직이는지를 보는 데 씁니다.</p>
      <p>처음 기록이 없을 때의 지난 추이는 거래소 세 곳의 1시간 비율로 채웠습니다(CoinGecko 는 지난 값을 주지 않습니다).</p>
    </div>
  );
}
