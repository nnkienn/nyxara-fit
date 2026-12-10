from dataclasses import replace

import pytest

from app.domain.errors import InvalidProfile, UnsafeGoal
from app.domain.nutrition.targets import BodyProfile, Targets, calc_targets

NAM = BodyProfile("male", 28, 170, 78, "light", "lose_fat")
HOA = BodyProfile("female", 59, 155, 58, "light", "stay_healthy")


# nnkienn: đối chiếu toàn bộ chỉ số của hai hồ sơ giả
@pytest.mark.parametrize(
    ("profile", "expected"),
    [
        (NAM, Targets(27.0, 1708, 2348, 1880, 140, 52, 213, False)),
        (HOA, Targets(24.1, 1093, 1503, 1500, 70, 42, 211, False)),
    ],
)
def test_calc_targets(profile, expected):
    assert calc_targets(profile) == expected


# nnkienn: sàn calo còn hiệu lực sau khi làm tròn
@pytest.mark.parametrize(
    ("profile", "expected"),
    [
        (BodyProfile("female", 30, 155, 50, "sedentary", "lose_fat"), 1200),
        (replace(NAM, height_cm=171, activity_level="sedentary"), 1720),
    ],
)
def test_calorie_floor(profile, expected):
    result = calc_targets(profile)
    assert (result.calories, result.floor_applied) == (expected, True)


# nnkienn: chặn hồ sơ ngoài miền hỗ trợ và mục tiêu thiếu an toàn
@pytest.mark.parametrize(
    ("profile", "error"),
    [
        (replace(NAM, age=17), InvalidProfile),
        (replace(NAM, height_cm=119), InvalidProfile),
        (replace(NAM, height_cm=221), InvalidProfile),
        (replace(NAM, weight_kg=29), InvalidProfile),
        (replace(NAM, weight_kg=251), InvalidProfile),
        (BodyProfile("female", 25, 165, 48, "light", "lose_fat"), UnsafeGoal),
    ],
)
def test_reject_invalid_targets(profile, error):
    with pytest.raises(error):
        calc_targets(profile)
