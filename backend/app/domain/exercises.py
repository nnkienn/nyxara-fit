from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Literal

Joint = Literal["knee", "back", "shoulder"]
Pattern = Literal["squat", "hinge", "push", "pull", "core", "balance", "cardio", "mobility"]


# nnkienn: bài tập và tải theo từng khớp
@dataclass(frozen=True)
class Exercise:
    id: str
    name_vi: str
    pattern: Pattern
    equipment: frozenset[str]
    level: int
    joint_load: Mapping[Joint, int]
    settings: frozenset[str]


# nnkienn: ràng buộc lọc bài tập
@dataclass(frozen=True)
class TrainingConstraints:
    setting: Literal["gym", "home"]
    equipment: frozenset[str]
    level: int
    painful_joints: frozenset[Joint]
    screening: Literal["ok", "caution"]
    excluded_ids: frozenset[str] = frozenset()


# nnkienn: ô chuyển động trong buổi tập
@dataclass(frozen=True)
class Slot:
    pattern: Pattern


# nnkienn: tối đa ba ứng viên đã xếp hạng cho một ô
@dataclass(frozen=True)
class SlotResult:
    slot: Slot
    candidates: tuple[Exercise, ...]


# nnkienn: phần chọn bài dành cho người dùng tự gõ (§4.2)
def select_exercises(
    library: Sequence[Exercise],
    constraints: TrainingConstraints,
    slots: Sequence[Slot],
) -> list[SlotResult]:
    raise NotImplementedError
