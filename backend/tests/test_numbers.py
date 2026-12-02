from decimal import Decimal

import pytest

from app.domain.numbers import round_half_up


# nnkienn: kiểm tra các điểm giữa với số dương, âm và bước làm tròn khác nhau
@pytest.mark.parametrize(
    ("value", "digits", "expected"),
    [
        (210.5, 0, 211),
        (-1.25, 1, -1.3),
        (2.675, 2, 2.68),
        (125, -1, 130),
        (Decimal("1e30"), 0, 10**30),
    ],
)
def test_round_half_up(value, digits, expected):
    assert round_half_up(value, digits) == expected
