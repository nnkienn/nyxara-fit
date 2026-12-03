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


# nnkienn: lọc tải khớp và xếp hạng tối đa ba bài khác nhau cho mỗi ô (§4.2)
def select_exercises(
    library: Sequence[Exercise],
    constraints: TrainingConstraints,
    slots: Sequence[Slot],
) -> list[SlotResult]:
    caution = constraints.screening == "caution"
    painful_joint_limit = 0 if caution else 1
    eligible = sorted(
        (
            exercise
            for exercise in library
            if constraints.setting in exercise.settings
            and exercise.equipment <= constraints.equipment
            and exercise.level <= constraints.level
            and exercise.id not in constraints.excluded_ids
            and all(
                exercise.joint_load.get(joint, 0) <= painful_joint_limit
                for joint in constraints.painful_joints
            )
            and (
                not caution
                or (exercise.level == 1 and all(load <= 1 for load in exercise.joint_load.values()))
            )
        ),
        key=lambda exercise: (
            abs(constraints.level - exercise.level),
            sum(exercise.joint_load.values()),
            exercise.id,
        ),
    )

    used: set[str] = set()
    result: list[SlotResult] = []
    for slot in slots:
        candidates: list[Exercise] = []
        for exercise in eligible:
            if exercise.pattern != slot.pattern or exercise.id in used:
                continue
            candidates.append(exercise)
            used.add(exercise.id)
            if len(candidates) == 3:
                break
        result.append(SlotResult(slot, tuple(candidates)))
    return result
