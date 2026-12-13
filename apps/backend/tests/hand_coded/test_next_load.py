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
