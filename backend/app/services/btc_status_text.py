"""판정값 → 템플릿 문장. LLM 해설이 없을 때 화면에 그대로 나가고, LLM 에게는 사실 요약으로 함께 건넨다."""
from __future__ import annotations

from datetime import date


def usd(v: float) -> str:
    return f'{round(v):,}달러'


def kdate(iso: str) -> str:
    d = date.fromisoformat(iso)
    return f'{d.year}년 {d.month}월 {d.day}일'


def kmonth(iso: str) -> str:
    d = date.fromisoformat(iso)
    return f'{d.year}년 {d.month}월'


def ieotdeon(word: str) -> str:
    """받침이 있으면 '이었던', 없으면 '였던'."""
    last = word[-1]
    has_final = '가' <= last <= '힣' and (ord(last) - ord('가')) % 28 != 0
    return f"'{word}'{'이었던' if has_final else '였던'}"


def phase_label(drawdown_pct: float) -> str:
    if drawdown_pct > -10:
        return '고점 근처'
    if drawdown_pct > -20:
        return '조정'
    return '약세장'


def phase_text(p: dict) -> str:
    dd = abs(p['drawdown_pct'])
    s = f"최고 종가 {usd(p['ath'])}({kdate(p['ath_date'])})보다 {dd:.0f}% 낮고, 최고 종가를 기록한 지 {p['days_since_ath']}일째입니다."
    bottoms = [abs(b['drawdown_pct']) for b in p['past_bottoms']]
    lo, hi = (round(min(bottoms)), round(max(bottoms))) if bottoms else (0, 0)
    if bottoms and lo == hi:
        s += f" 과거 약세장 바닥은 최고 종가 대비 -{lo}%였습니다."
    elif bottoms:
        s += f" 과거 약세장 바닥은 최고 종가 대비 -{lo}~-{hi}%였습니다."
    return s


def valuation_text(v: dict) -> str:
    gap = v['vs_realized_pct']
    rel = f"{abs(gap):.0f}% {'낮습니다' if gap < 0 else '높습니다'}"
    s = f"시장 전체의 평균 매입단가(실현가격) {usd(v['realized_price'])}보다 {rel}."
    since = date.fromisoformat(v['history_from']).year
    s += f" {since}년 이후 전체 날짜 중 지금보다 쌌던 날은 {v['cheaper_days_pct']:.0f}%입니다."
    if v['zone_index'] <= 1:
        if v['last_seen_this_low']:
            s += f" 이만큼 싼 수준은 {kmonth(v['last_seen_this_low'])} 이후 처음입니다."
        else:
            s += f" {since}년 이후 가장 싼 수준입니다."
    return s


def trend_text(t: dict) -> str:
    side = '위' if t['above_sma50'] else '아래'
    s = (f"가격이 50일 평균 {usd(t['sma50'])}보다 {abs(t['vs_sma50_pct']):.0f}% {side}에 있고,"
         f" 30일 동안 {abs(t['momentum_30d_pct']):.0f}% {'올랐' if t['momentum_30d_pct'] >= 0 else '내렸'}습니다.")
    if t['state'] == -1:
        s += f" 가격이 50일 평균({usd(t['sma50'])}) 위로 올라서면 하락 추세가 끝난 것으로 봅니다."
    elif t['state'] == 1:
        s += f" 가격이 50일 평균({usd(t['sma50'])}) 아래로 내려가면 상승 추세가 끝난 것으로 봅니다."
    else:
        s += ' 50일 평균과 30일 흐름이 서로 다른 방향이라 추세가 정해지지 않았습니다.'
    return s


def analog_text(a: dict, zone: str, trend_label: str) -> str:
    if not a.get('days'):
        return f"가격 수준이 '{zone}'이고 추세가 {ieotdeon(trend_label)} 날이 과거에 없어 비교할 수 없습니다."
    s = (f"가격 수준이 '{zone}'이고 추세가 {ieotdeon(trend_label)} 날은 2012년 이후 {a['episodes']}번의 시기에 걸쳐"
         f" {a['days']}일 있었습니다. 그날 샀다면 1년 뒤 오른 경우가 {a['up_pct']}%였고, 수익률 중앙값은"
         f" {a['median_return_pct']:+d}%였습니다. 그 1년 사이 산 가격보다 더 내려간 폭은 중앙값 {abs(a['median_dip_pct'])}%,"
         f" 가장 컸을 때 {abs(a['worst_dip_pct'])}%였습니다.")
    if a['episodes'] < 5:
        s += ' 사례가 적어 참고만 하시기 바랍니다.'
    return s


def headline(facts: dict) -> str:
    p, v, t = facts['phase'], facts['valuation'], facts['trend']
    return f"{phase_label(p['drawdown_pct'])} · 가격 수준 {v['zone']} · 추세 {t['label']}"


def build_texts(facts: dict) -> dict:
    v, t = facts['valuation'], facts['trend']
    return {
        'headline': headline(facts),
        'phase_label': phase_label(facts['phase']['drawdown_pct']),
        'phase': phase_text(facts['phase']),
        'valuation': valuation_text(v),
        'trend': trend_text(t),
        'analogs': analog_text(facts['analogs'], v['zone'], t['label']),
    }
