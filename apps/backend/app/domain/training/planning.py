from typing import Literal

from app.domain.training.exercises import Pattern, Slot

BEGINNER: tuple[tuple[Pattern, ...], ...] = (
    ("hinge", "push", "core"),
    ("squat", "pull", "balance"),
    ("cardio", "mobility"),
)
EXPERIENCED: tuple[tuple[Pattern, ...], ...] = (
    ("squat", "hinge", "core"),
    ("push", "pull", "core"),
    ("cardio", "mobility", "balance"),
)
GENTLE: tuple[tuple[Pattern, ...], ...] = (
    ("balance", "mobility"),
    ("cardio", "mobility"),
    ("balance", "cardio"),
)


# nnkienn: dựng khung chuyển động theo số buổi, mức và kết quả sàng lọc
def build_slots(
    sessions_per_week: int, level: int, screening: Literal["ok", "caution"]
) -> tuple[tuple[Slot, ...], ...]:
    templates = GENTLE if screening == "caution" else BEGINNER if level == 1 else EXPERIENCED
    return tuple(
        tuple(Slot(pattern) for pattern in templates[index % len(templates)])
        for index in range(sessions_per_week)
    )
