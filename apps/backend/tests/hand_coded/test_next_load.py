from dataclasses import replace
from datetime import date

import pytest

from app.domain.training.progression import Prescription, SessionLog, SetLog, next_load

WEIGHTED = Prescription(3, 8, 12, 50.0, 2.5)
BODYWEIGHT = replace(WEIGHTED, weight_kg=None)
PASSED = SessionLog(date(2026, 12, 3), (SetLog(12, 50),) * 3, 2, False)
MISSED = SessionLog(date(2026, 12, 3), (SetLog(7, 50),) * 3, 3, False)
MISSED_BEFORE = replace(MISSED, day=date(2026, 12, 1))
BODYWEIGHT_PASSED = replace(PASSED, sets=(SetLog(20, None),) * 3, effort=1)
BODYWEIGHT_MISSED = replace(MISSED, sets=(SetLog(3, None),))


# nnkienn: kiểm tra thứ tự luật tăng, giảm, giữ và đổi bài
@pytest.mark.parametrize(
    ("current", "history", "action", "expected"),
    [
        (WEIGHTED, (), "hold", WEIGHTED),
        (WEIGHTED, (replace(PASSED, pain=True),), "swap", WEIGHTED),
        (WEIGHTED, (MISSED_BEFORE, PASSED), "increase", replace(WEIGHTED, weight_kg=52.5)),
        (WEIGHTED, (MISSED,), "hold", WEIGHTED),
        (WEIGHTED, (replace(PASSED, sets=(SetLog(12, 50), SetLog(12, 50), SetLog(12, 45))),),
         "hold", WEIGHTED),
        (WEIGHTED, (replace(PASSED, sets=(SetLog(12, None),) * 3),), "hold", WEIGHTED),
        (WEIGHTED, (MISSED_BEFORE, MISSED), "decrease", replace(WEIGHTED, weight_kg=45.0)),
        (
            replace(WEIGHTED, weight_kg=47.5),
            (MISSED_BEFORE, MISSED),
            "decrease",
            replace(WEIGHTED, weight_kg=42.5),
        ),
        (
            replace(WEIGHTED, weight_kg=2.5),
            (MISSED_BEFORE, MISSED),
            "hold",
            replace(WEIGHTED, weight_kg=2.5),
        ),
        (BODYWEIGHT, (BODYWEIGHT_PASSED,), "increase", replace(BODYWEIGHT, rep_min=10, rep_max=14)),
        (
            replace(BODYWEIGHT, rep_min=18, rep_max=20),
            (BODYWEIGHT_PASSED,),
            "hold",
            replace(BODYWEIGHT, rep_min=18, rep_max=20),
        ),
        (
            replace(BODYWEIGHT, rep_min=5, rep_max=8),
            (replace(BODYWEIGHT_MISSED, day=date(2026, 12, 1)), BODYWEIGHT_MISSED),
            "decrease",
            replace(BODYWEIGHT, rep_min=4, rep_max=6),
        ),
    ],
)
def test_next_load(current, history, action, expected):
    result = next_load(current, history)
    assert (result.action, result.next) == (action, expected)
    assert result.reason.strip()


# nnkienn: chỉ tăng sau hai buổi đủ từng lượt, tôn trọng trần, sàn và báo đau
def test_timed_load():
    current = Prescription(2, 0, 0, None, 0, hold_seconds=10)
    passed = replace(PASSED, sets=(SetLog(0, None, 70),) * 2)
    missed = replace(passed, sets=(SetLog(0, None, 4), *passed.sets[1:]))
    before = replace(passed, day=MISSED_BEFORE.day)
    short = replace(missed, day=MISSED_BEFORE.day)
    assert next_load(current, [passed]).action == "hold"
    assert next_load(current, [before, passed]).next.hold_seconds == 15
    assert next_load(current, [before, missed]).action == "hold"
    assert next_load(current, [short, missed]).next.hold_seconds == 5
    assert next_load(current, [before, replace(passed, pain=True)]).action == "swap"
    assert next_load(replace(current, hold_seconds=60), [before, passed]).action == "hold"
    assert next_load(replace(current, hold_seconds=5), [short, missed]).action == "hold"
