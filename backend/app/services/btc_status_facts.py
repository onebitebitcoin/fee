"""'지금 비트코인 상황' 카드의 숫자 계산. 외부 호출 없이 일봉 종가·MVRV 목록만 받는 순수 함수 모음.

판정 기준은 2013~2026년 일봉 백테스트에서 고른 것이다.
- 추세: 가격이 50일 평균보다 위인지와 30일 수익률 부호. 표본 밖(2021~2026)에서도 무작위 타이밍보다 나았던 유일한 계열이다.
- 가격 수준: MVRV(시가총액 ÷ 실현시가총액). 1 미만이었던 과거 구간은 모두 1~2년 뒤 큰 상승으로 이어졌다.
  RSI·볼린저 같은 과매도 지표는 백테스트에서 예측력이 없어 쓰지 않는다.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from statistics import median

TREND_SMA_DAYS = 50
MOMENTUM_DAYS = 30
FORWARD_DAYS = 365
ANALOG_MIN_GAP_DAYS = 60  # 비슷한 날 사이가 이보다 멀면 서로 다른 사례로 센다
CYCLE_BOTTOM_MIN_DD = -0.70  # 고점 대비 이보다 깊게 내린 하락만 사이클 바닥으로 센다
VALUATION_HISTORY_FROM = date(2012, 1, 1)
LAST_SEEN_SKIP_DAYS = 30  # '이 수준은 언제 이후 처음' 을 찾을 때 최근 며칠은 건너뛴다
CHART_DAYS = 1460  # 추세 차트: 화면에서 6개월·1년·4년을 고르므로 4년치를 보낸다

# (상한 MVRV, 이름, 설명). 경계는 적립식 백테스트에서 매수 배수를 나눈 값과 같다.
VALUATION_ZONES: tuple[tuple[float, str, str], ...] = (
    (1.0, '매우 쌈', '시장 전체 평균 매입단가보다 낮음'),
    (1.5, '쌈', '평균 매입단가를 조금 웃돎'),
    (2.5, '보통', '평소 범위'),
    (3.5, '비쌈', '평균 매입단가의 2.5배 이상'),
    (float('inf'), '과열', '과거 사이클 고점 근처'),
)


@dataclass(frozen=True)
class Series:
    """날짜 오름차순 일봉. mvrv 는 날짜마다 있어야 한다."""
    dates: list[date]
    closes: list[float]
    mvrvs: list[float]


def zone_index(mvrv: float) -> int:
    return next(i for i, (hi, _, _) in enumerate(VALUATION_ZONES) if mvrv < hi)


def _sma(values: list[float], n: int) -> float | None:
    return sum(values[-n:]) / n if len(values) >= n else None


def cycle_phase(s: Series) -> dict:
    """고점 대비 위치와 과거 사이클 바닥(고점 대비 -70% 이상 하락한 약세장의 최저점)."""
    peak_i = 0
    bottoms: list[dict] = []
    episode_min_i: int | None = None
    for i, c in enumerate(s.closes):
        if c > s.closes[peak_i]:
            if episode_min_i is not None and s.closes[episode_min_i] / s.closes[peak_i] - 1 <= CYCLE_BOTTOM_MIN_DD:
                bottoms.append({'date': s.dates[episode_min_i].isoformat(),
                                'drawdown_pct': round((s.closes[episode_min_i] / s.closes[peak_i] - 1) * 100, 1)})
            peak_i, episode_min_i = i, None
        elif episode_min_i is None or c < s.closes[episode_min_i]:
            episode_min_i = i
    last = s.closes[-1]
    return {
        'ath': s.closes[peak_i],
        'ath_date': s.dates[peak_i].isoformat(),
        'drawdown_pct': round((last / s.closes[peak_i] - 1) * 100, 1),
        'days_since_ath': (s.dates[-1] - s.dates[peak_i]).days,
        'past_bottoms': bottoms,
    }


def valuation(s: Series) -> dict:
    cur = s.mvrvs[-1]
    zi = zone_index(cur)
    hist = [m for d, m in zip(s.dates, s.mvrvs) if d >= VALUATION_HISTORY_FROM]
    cheaper_share = sum(1 for m in hist if m < cur) / len(hist) if hist else 0.0
    last_seen = None
    cutoff = s.dates[-1].toordinal() - LAST_SEEN_SKIP_DAYS
    for d, m in zip(reversed(s.dates), reversed(s.mvrvs)):
        if d.toordinal() <= cutoff and m <= cur:
            last_seen = d.isoformat()
            break
    return {
        'mvrv': round(cur, 3),
        'realized_price': s.closes[-1] / cur,
        'vs_realized_pct': round((cur - 1) * 100, 1),
        'zone_index': zi,
        'zone': VALUATION_ZONES[zi][1],
        'zone_desc': VALUATION_ZONES[zi][2],
        'cheaper_days_pct': round(cheaper_share * 100, 1),
        'history_from': VALUATION_HISTORY_FROM.isoformat(),
        'last_seen_this_low': last_seen,
    }


def trend_state(closes: list[float], i: int) -> int:
    """1=상승, -1=하락, 0=혼조. 50일 평균 위·아래와 30일 수익률 부호가 같은 방향일 때만 추세로 본다."""
    window = closes[: i + 1]
    sma = _sma(window, TREND_SMA_DAYS)
    if sma is None or i < MOMENTUM_DAYS:
        return 0
    above = closes[i] > sma
    mom_up = closes[i] > closes[i - MOMENTUM_DAYS]
    return 1 if above and mom_up else -1 if not above and not mom_up else 0


def trend(s: Series) -> dict:
    c = s.closes
    sma50 = _sma(c, TREND_SMA_DAYS)
    state = trend_state(c, len(c) - 1)
    above = c[-1] > sma50
    since = 0
    for i in range(len(c) - 2, TREND_SMA_DAYS - 2, -1):
        if (c[i] > _sma(c[: i + 1], TREND_SMA_DAYS)) != above:
            break
        since += 1
    return {
        'state': state,
        'label': {1: '상승', -1: '하락', 0: '혼조'}[state],
        'sma50': sma50,
        'vs_sma50_pct': round((c[-1] / sma50 - 1) * 100, 1),
        'momentum_30d_pct': round((c[-1] / c[-1 - MOMENTUM_DAYS] - 1) * 100, 1),
        'days_on_this_side': since + 1,
        'above_sma50': above,
    }


def analogs(s: Series) -> dict:
    """가격 수준 구간과 추세가 지금과 같았던 과거 날들의 1년 뒤 결과."""
    cur_zone = zone_index(s.mvrvs[-1])
    cur_trend = trend_state(s.closes, len(s.closes) - 1)
    rets: list[float] = []
    dips: list[float] = []
    episodes = 0
    prev_day: int | None = None
    for i in range(len(s.closes) - FORWARD_DAYS):
        if s.dates[i] < VALUATION_HISTORY_FROM:
            continue
        if zone_index(s.mvrvs[i]) != cur_zone or trend_state(s.closes, i) != cur_trend:
            continue
        seg = s.closes[i: i + FORWARD_DAYS + 1]
        rets.append(seg[-1] / seg[0] - 1)
        dips.append(min(seg) / seg[0] - 1)
        day = s.dates[i].toordinal()
        if prev_day is None or day - prev_day > ANALOG_MIN_GAP_DAYS:
            episodes += 1
        prev_day = day
    if not rets:
        return {'days': 0, 'episodes': 0}
    return {
        'days': len(rets),
        'episodes': episodes,
        'forward_days': FORWARD_DAYS,
        'up_pct': round(sum(1 for r in rets if r > 0) / len(rets) * 100),
        'median_return_pct': round(median(rets) * 100),
        'median_dip_pct': round(median(dips) * 100),
        'worst_dip_pct': round(min(dips) * 100),
    }


# 차트 기간별 점선: 6개월은 50일, 1년은 200일, 4년은 200주(1400일) 이동평균
CHART_SMA_DAYS = (TREND_SMA_DAYS, 200, 1400)


def recent_chart(s: Series, days: int = CHART_DAYS) -> dict:
    """추세 차트용: 최근 days 일 종가와 그날의 50일·200일·1400일 평균(앞 기간이 모자라면 None)."""
    start = max(0, len(s.closes) - days)
    prefix = [0.0]
    for c in s.closes:
        prefix.append(prefix[-1] + c)

    def smas(n: int) -> list[int | None]:
        return [round((prefix[i + 1] - prefix[i + 1 - n]) / n) if i + 1 >= n else None
                for i in range(start, len(s.closes))]

    return {'dates': [d.isoformat() for d in s.dates[start:]],
            'closes': [round(c) for c in s.closes[start:]],
            **{f'sma{n}': smas(n) for n in CHART_SMA_DAYS}}


def compute_facts(s: Series) -> dict:
    if len(s.closes) < 400 or not (len(s.dates) == len(s.closes) == len(s.mvrvs)):
        raise ValueError('상황 판정에 필요한 일봉 데이터가 부족합니다')
    return {
        'price': s.closes[-1],
        'phase': cycle_phase(s),
        'valuation': valuation(s),
        'trend': trend(s),
        'analogs': analogs(s),
        'chart': recent_chart(s),
    }
