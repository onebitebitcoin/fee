#!/usr/bin/env python3
"""'지금 비트코인 상황' 핵심 한 줄 생성 — 서버 호스트의 사용자 타이머(lab-fee-btc-note)가 6시간마다 실행한다.

1. 운영 API(/api/v1/market/btc-status)에서 판정값과 템플릿 문장을 받는다.
2. claude -p(도구 없음)에게 그 사실만으로 24자 이내 핵심 한 줄을 쓰게 한다.
3. 판정값에 없는 숫자, 매수·매도 권유, 단정 표현이 있으면 버리고 한 번 더 쓰게 한다.
4. 통과한 해설만 BTC_NOTE_DIR/btc_note.json 에 원자적으로 쓴다. 컨테이너가 이 폴더를 읽기 전용으로 마운트한다.
   실패하면 파일을 건드리지 않고 종료 코드 1로 끝나서 systemd 실패 알림(lab-failure@)이 간다.
   화면은 해설이 24시간 넘게 갱신되지 않으면 템플릿 문장으로 돌아간다.

서버 파이썬이 3.10이고 가상환경이 없으므로 표준 라이브러리만 쓴다.
"""
from __future__ import annotations

import json
import logging
import os
import re
import subprocess
import sys
import tempfile
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

STATUS_URL = os.environ.get('BTC_STATUS_URL', 'https://fee.onebitebitcoin.com/api/v1/market/btc-status')
OUT_DIR = Path(os.environ.get('BTC_NOTE_DIR', '/home/measly/lab/fee-btc-note'))
CLAUDE_BIN = os.environ.get('CLAUDE_BIN', 'claude')
MODEL = os.environ.get('BTC_NOTE_MODEL', 'sonnet')
ATTEMPTS = 2
HEADLINE_MAX = 24

FORBIDDEN = ('매수하세요', '매도하세요', '사세요', '파세요', '사야 ', '팔아야', '추천', '반드시', '보장',
             '절호', '기회입니다', '확실히', '확실합니다', '바닥입니다', '바닥이다', '바닥을 찍', '폭등할', '폭락할', '!')
GENERIC_NUMBERS = {1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 24, 30, 50, 90, 100, 200, 365}
NUM_RE = re.compile(r'\d[\d,]*(?:\.\d+)?')

log = logging.getLogger('btc_status_note')

PROMPT = """너는 비트코인 수수료 비교 사이트 첫 화면 '지금 비트코인 상황' 카드의 맨 위 한 줄을 쓴다.
카드 아래에는 하락률 막대, 가격 수준 눈금, 추세 차트, 과거 비교 숫자가 그림으로 따로 나온다.
너는 그것들을 함께 읽었을 때 지금이 어떤 상황인지 핵심만 한 줄로 쓴다.

아래 [판정값]과 [사실 문장]만 근거로 쓴다. 거기에 없는 사실, 뉴스, 원인 추측, 가격 예측은 쓰지 않는다.

규칙
- {headline_max}자 이내 한 줄. 마침표 없이 명사형이나 짧은 구로 끝낸다. 형식: '<과거와 비교한 가격 위치>, <지금 추세>'.
  가격 위치와 추세가 같은 방향인지 엇갈리는지가 드러나게 쓴다.
- 숫자는 꼭 필요할 때만 하나까지 쓰고, [판정값]이나 [사실 문장]에 나온 값만 쓴다.
- 매수·매도를 권하거나, 바닥·고점을 단정하거나, 앞으로의 방향을 예언하지 않는다.
- 느낌표, 이모지, 과장, 'A가 아니라 B' 구문을 쓰지 않는다.

출력은 JSON 하나만 쓴다. 다른 글자는 쓰지 않는다.
{{"headline": "..."}}

[판정값]
{facts}

[사실 문장]
{texts}
"""


def fetch_status(url: str = STATUS_URL) -> dict:
    req = urllib.request.Request(url, headers={'User-Agent': 'fee-btc-note/1.0'})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode('utf-8'))


def build_prompt(status: dict) -> str:
    texts = status['texts']
    lines = [texts[k] for k in ('headline', 'phase', 'valuation', 'trend', 'analogs')]
    facts = {k: v for k, v in status['facts'].items() if k != 'chart'}  # 차트 원자료는 해설에 필요 없다
    return PROMPT.format(headline_max=HEADLINE_MAX, facts=json.dumps(facts, ensure_ascii=False),
                         texts='\n'.join(f'- {line}' for line in lines))


def run_claude(prompt: str) -> str:
    cmd = [CLAUDE_BIN, '-p', '--model', MODEL, '--tools', '', '--strict-mcp-config',
           '--no-session-persistence', '--output-format', 'text']
    with tempfile.TemporaryDirectory() as cwd:  # 프로젝트 설정·CLAUDE.md 가 섞이지 않도록 빈 폴더에서 돌린다
        done = subprocess.run(cmd, input=prompt, capture_output=True, text=True, timeout=300, cwd=cwd)
    if done.returncode != 0:
        raise RuntimeError(f'claude 종료 코드 {done.returncode}: {(done.stderr or done.stdout).strip()[:300]}')
    return done.stdout


def parse_note(raw: str) -> dict:
    start, end = raw.find('{'), raw.rfind('}')
    if start < 0 or end <= start:
        raise ValueError('응답에서 JSON 을 찾지 못했습니다')
    data = json.loads(raw[start:end + 1])
    return {'headline': str(data.get('headline', '')).strip()}


def _walk_numbers(obj: object, out: set) -> None:
    if isinstance(obj, bool):
        return
    if isinstance(obj, (int, float)):
        v = abs(float(obj))
        out.update({round(v), round(v, 1)})
        if v >= 1000:
            out.update({round(v, -2), round(v, -3)})
    elif isinstance(obj, str):
        if re.fullmatch(r'\d{4}-\d{2}-\d{2}', obj):
            y, m, d = obj.split('-')
            out.update({int(y), int(m), int(d)})
        for tok in NUM_RE.findall(obj):
            out.add(_num(tok))
    elif isinstance(obj, dict):
        for v in obj.values():
            _walk_numbers(v, out)
    elif isinstance(obj, list):
        for v in obj:
            _walk_numbers(v, out)


def _num(tok: str) -> float:
    v = float(tok.replace(',', ''))
    return round(v) if v.is_integer() else round(v, 1)


def allowed_numbers(status: dict) -> set:
    out: set = set(GENERIC_NUMBERS)
    _walk_numbers({k: v for k, v in status['facts'].items() if k != 'chart'}, out)
    _walk_numbers(status['texts'], out)
    return out


def validate_note(note: dict, status: dict) -> list[str]:
    errors = []
    text = note['headline']
    if not text or len(text) > HEADLINE_MAX:
        errors.append(f'길이 {len(text)}자(최대 {HEADLINE_MAX}자)')
    errors += [f'금지 표현 "{w}"' for w in FORBIDDEN if w in text]
    allowed = allowed_numbers(status)
    errors += [f'근거 없는 숫자 {tok}' for tok in NUM_RE.findall(text) if _num(tok) not in allowed]
    return errors


def write_atomic(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix='.btc_note.', suffix='.json')
    with os.fdopen(fd, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    os.chmod(tmp, 0o644)
    os.replace(tmp, path)


def main() -> int:
    logging.basicConfig(level=logging.INFO, format='%(asctime)s %(levelname)s %(message)s')
    status = fetch_status()
    prompt = build_prompt(status)
    for attempt in range(1, ATTEMPTS + 1):
        try:
            note = parse_note(run_claude(prompt))
        except (RuntimeError, ValueError, subprocess.TimeoutExpired) as exc:
            log.warning('시도 %d 실패: %s', attempt, exc)
            continue
        errors = validate_note(note, status)
        if errors:
            log.warning('시도 %d 검증 실패: %s | %s', attempt, '; '.join(errors), note)
            prompt += '\n\n직전 답변이 규칙을 어겼다: ' + '; '.join(errors) + '. 규칙을 지켜 다시 써라.'
            continue
        out = {**note, 'generated_at': datetime.now(timezone.utc).isoformat(), 'model': MODEL,
               'price': status['facts']['price'], 'facts_computed_at': status.get('computed_at')}
        write_atomic(OUT_DIR / 'btc_note.json', out)
        log.info('해설 저장: %s', note['headline'])
        return 0
    log.error('해설을 만들지 못했습니다. 화면은 템플릿 문장을 보여 줍니다')
    return 1


if __name__ == '__main__':
    sys.exit(main())
