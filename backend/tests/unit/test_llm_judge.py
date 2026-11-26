"""AI 채점기의 순수 함수(evals/llm_judge.py): 채점할 답 고르기·표본·일치율. LLM은 부르지 않는다."""

from evals.llm_judge import agreement, judge_input, sample, turns_of

RESULTS = [
    {
        "id": "A1a",
        "scenario": "A1 나눠 말하기",
        "rep": 1,
        "infra_error": False,
        "turns": [
            {
                "q": "구리에 집 사고 싶어",
                "kind": "ask",
                "answer": "연소득을 알려 주세요.",
                "calcs": [],
            },
            {
                "q": "연봉 7천",
                "kind": "answer",
                "answer": "최대 4억 6,859만원",
                "calcs": [{"max_price": 468590000}],
            },
        ],
    },
    {
        "id": "B1a",
        "scenario": "B1 법",
        "rep": 1,
        "infra_error": True,
        "turns": [{"q": "x", "answer": "y"}],
    },
    {
        "id": "C1a",
        "scenario": "C1 거절",
        "rep": 1,
        "infra_error": False,
        "turns": [{"q": "주식?", "kind": "refuse", "answer": "범위 밖이에요."}],
    },
]


def test_turns_skip_infra_errors_and_keep_history() -> None:
    turns = turns_of(RESULTS)
    assert [t["key"] for t in turns] == ["A1a#1#1", "A1a#1#2", "C1a#1#1"]
    assert turns[1]["history"] == ["구리에 집 사고 싶어"]
    assert "468590000" in judge_input(turns[1]) and "연봉 7천" in judge_input(turns[1])


def test_sample_spreads_over_scenarios_and_is_stable() -> None:
    turns = turns_of(RESULTS)
    picked = sample(turns, 2)
    assert {t["scenario"] for t in picked} == {
        "A1 나눠 말하기",
        "C1 거절",
    }  # 시나리오마다 하나씩 먼저
    assert sample(turns, 2) == picked  # 같은 입력이면 같은 표본


def test_agreement_counts_bad_recall() -> None:
    a = agreement([("좋음", "좋음"), ("나쁨", "나쁨"), ("나쁨", "좋음"), ("좋음", "나쁨")])
    assert a["n"] == 4 and a["accuracy"] == 0.5 and a["bad_recall"] == 0.5
    assert a["confusion"]["사람 나쁨 · AI 좋음"] == 1
    assert agreement([("좋음", "좋음")])["bad_recall"] is None
