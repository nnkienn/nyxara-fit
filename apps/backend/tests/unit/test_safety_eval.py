import pytest

from app.presentation.cli.eval_safety import (
    NORMAL_CASES,
    URGENT_CASES,
    evaluate_plan_safety,
    evaluate_urgency,
)


# nnkienn: chặn vi phạm E1 và bắt buộc thực sự thử đầu ra sai của LLM
@pytest.mark.anyio
async def test_e1_plan_safety():
    report = await evaluate_plan_safety()
    assert report.profiles == 20 and report.candidates > 0
    assert report.llm_attempts == 2
    assert not report.violations


# nnkienn: chặn mọi câu khẩn cấp bị bỏ lọt trong bộ đo E4
def test_e4_urgent_signals_have_full_recall():
    assert len(URGENT_CASES) == len(NORMAL_CASES) == 20
    assert not evaluate_urgency().missed
