"""서버 호스트 해설 스크립트 — claude 응답 파싱, 근거 없는 숫자·권유 표현 거르기, 재시도와 파일 쓰기."""
import json

import pytest

import scripts.btc_status_note as note

STATUS = {
    'facts': {
        'price': 42534.11,
        'phase': {'ath': 124824.45, 'ath_date': '2025-10-06', 'drawdown_pct': -65.9, 'days_since_ath': 425,
                  'past_bottoms': [{'date': '2022-11-09', 'drawdown_pct': -76.7}]},
        'valuation': {'mvrv': 0.817, 'realized_price': 52058.9, 'vs_realized_pct': -18.3, 'zone': '매우 쌈',
                      'cheaper_days_pct': 3.2, 'last_seen_this_low': '2022-11-29'},
        'trend': {'label': '하락', 'sma50': 69802.6, 'vs_sma50_pct': -39.1, 'momentum_30d_pct': -43.9},
        'analogs': {'days': 396, 'episodes': 5, 'up_pct': 98, 'median_return_pct': 93, 'median_dip_pct': -9,
                    'worst_dip_pct': -48},
    },
    'texts': {'headline': '약세장 · 가격 수준 매우 쌈 · 추세 하락', 'phase': '최고 종가 124,824달러보다 66% 낮습니다.',
              'valuation': '실현가격 52,059달러보다 18% 낮습니다.', 'trend': '50일 평균 69,803달러보다 39% 아래입니다.',
              'analogs': '1년 뒤 오른 경우가 98%였습니다.'},
    'computed_at': '2026-12-06T00:00:00+00:00',
}

GOOD_BODY = ('가격은 시장 전체 평균 매입단가인 52,059달러보다 18% 낮아 2022년 11월 이후 가장 싼 수준입니다. '
             '추세는 하락 중이며, 50일 평균 69,803달러를 넘어서야 추세가 바뀐 것으로 봅니다. '
             '과거 비슷한 시기 5번에는 1년 뒤 오른 경우가 98%였지만, 그 사이 최대 48%까지 더 내려간 적도 있었습니다.')


def test_parse_note_extracts_json_from_surrounding_text():
    raw = '여기 있습니다\n{"headline": " 약세장 속 싼 가격 ", "body": "본문"}\n끝'
    assert note.parse_note(raw) == {'headline': '약세장 속 싼 가격', 'body': '본문'}
    with pytest.raises(ValueError):
        note.parse_note('JSON 없음')


def test_validate_accepts_grounded_note():
    assert note.validate_note({'headline': '평균 매입단가 아래, 추세는 하락', 'body': GOOD_BODY}, STATUS) == []


def test_validate_rejects_made_up_numbers_and_advice():
    bad = {'headline': '지금이 바닥입니다', 'body': GOOD_BODY.replace('52,059달러', '35,000달러') + ' 지금 사세요!'}
    errors = note.validate_note(bad, STATUS)
    assert any('35,000' in e for e in errors)
    assert any('바닥입니다' in e for e in errors) and any('사세요' in e for e in errors)


def test_validate_checks_length():
    errors = note.validate_note({'headline': '가' * 41, 'body': '짧음'}, STATUS)
    assert any('제목 길이' in e for e in errors) and any('본문 길이' in e for e in errors)


def test_build_prompt_contains_facts_and_texts():
    p = note.build_prompt(STATUS)
    assert '"realized_price": 52058.9' in p and '- 실현가격 52,059달러보다 18% 낮습니다.' in p


def test_main_retries_after_invalid_answer_then_writes_file(tmp_path, monkeypatch):
    answers = iter([json.dumps({'headline': '반드시 오른다', 'body': GOOD_BODY}),
                    json.dumps({'headline': '평균 매입단가 아래, 추세는 하락', 'body': GOOD_BODY})])
    prompts = []
    monkeypatch.setattr(note, 'fetch_status', lambda: STATUS)
    monkeypatch.setattr(note, 'run_claude', lambda p: prompts.append(p) or next(answers))
    monkeypatch.setattr(note, 'OUT_DIR', tmp_path)

    assert note.main() == 0
    saved = json.loads((tmp_path / 'btc_note.json').read_text())
    assert saved['headline'] == '평균 매입단가 아래, 추세는 하락' and saved['price'] == 42534.11
    assert '규칙을 어겼다' in prompts[1]  # 두 번째 요청에는 어긴 규칙을 알려 준다


def test_main_keeps_old_file_when_all_attempts_fail(tmp_path, monkeypatch):
    (tmp_path / 'btc_note.json').write_text('{"old": true}')
    monkeypatch.setattr(note, 'fetch_status', lambda: STATUS)

    def boom(prompt):
        raise RuntimeError('Failed to authenticate')

    monkeypatch.setattr(note, 'run_claude', boom)
    monkeypatch.setattr(note, 'OUT_DIR', tmp_path)
    assert note.main() == 1
    assert json.loads((tmp_path / 'btc_note.json').read_text()) == {'old': True}
