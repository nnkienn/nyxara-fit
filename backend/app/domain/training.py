from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date
from typing import Literal


# nnkienn: nhật ký một hiệp tập
@dataclass(frozen=True)
class SetLog:
    reps: int
    weight_kg: float | None


# nnkienn: nhật ký của một bài trong buổi tập
@dataclass(frozen=True)
class SessionLog:
    day: date
    sets: tuple[SetLog, ...]
    effort: Literal[1, 2, 3]
    pain: bool


# nnkienn: số hiệp, số lần và mức tạ được giao
@dataclass(frozen=True)
class Prescription:
    sets: int
    rep_min: int
    rep_max: int
    weight_kg: float | None
    weight_step_kg: float


# nnkienn: quyết định cho lần tập kế tiếp
@dataclass(frozen=True)
class LoadDecision:
    action: Literal["increase", "hold", "decrease", "swap"]
    next: Prescription
    reason: str


# nnkienn: phần chỉnh tải dành cho người dùng tự gõ (§4.3)
def next_load(current: Prescription, history: Sequence[SessionLog]) -> LoadDecision:
    raise NotImplementedError
