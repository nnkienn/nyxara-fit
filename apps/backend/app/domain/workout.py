from dataclasses import dataclass, replace
from datetime import date, datetime
from typing import Literal
from uuid import UUID

from app.domain.errors import HealthConflict
from app.domain.exercises import Joint, Pattern

Effort = Literal[1, 2, 3]
Pain = Literal["urgent", "ongoing", "knee", "back", "shoulder"]
Action = Literal["start", "record_set", "resume", "next", "finish", "report_pain", "swap_exercise"]
Phase = Literal[
    "no_plan", "rest_day", "no_exercises", "ready", "exercise", "rest", "effort", "complete",
    "stopped",
]
StopReason = Literal["urgent", "pain", "screening"]


# nnkienn: bài đang tập và số hiệp thực tế người dùng đã xác nhận
@dataclass(frozen=True)
class WorkoutExercise:
    pattern: Pattern
    exercise_id: str
    name_vi: str
    explanation: str
    sets_completed: int = 0


# nnkienn: nhật ký buổi tập có revision để chặn thao tác trùng lặp từ nhiều thiết bị
@dataclass(frozen=True)
class Workout:
    items: tuple[WorkoutExercise, ...]
    position: int = 0
    revision: int = 0
    rest_started_at: datetime | None = None
    effort: Effort | None = None
    finished_at: datetime | None = None
    stopped: StopReason | None = None
    pain_exercise_ids: frozenset[str] = frozenset()
    painful_joints: frozenset[Joint] = frozenset()
    previous_sets: int = 0
    swapped: bool = False
    skipped: bool = False
    initial_plan_revision: int = 0

    # nnkienn: xác định bước theo nhật ký thay vì yêu cầu frontend suy luận
    def phase(self) -> Phase:
        if self.stopped:
            return "stopped"
        if self.finished_at:
            return "complete"
        if self.revision == 0:
            return "ready"
        if self.position >= len(self.items):
            return "effort"
        if self.rest_started_at:
            return "rest"
        return "exercise"

    # nnkienn: tổng các hiệp trước và sau đổi bài
    def completed_sets(self) -> int:
        return self.previous_sets + sum(item.sets_completed for item in self.items)


# nnkienn: hợp đồng chỉ trả ô hiện tại và dữ liệu UI cần hiển thị
@dataclass(frozen=True)
class TodayWorkout:
    day: date
    status: Phase
    plan_id: UUID | None = None
    revision: int = 0
    exercise: WorkoutExercise | None = None
    exercise_number: int = 0
    exercise_count: int = 0
    completed_sets: int = 0
    rest_started_at: datetime | None = None
    effort: Effort | None = None
    stopped: StopReason | None = None
    swapped: bool = False
    skipped: bool = False


# nnkienn: lựa chọn thay cùng nhóm động tác để frontend hiện danh sách đã lọc
@dataclass(frozen=True)
class ExerciseAlternative:
    exercise_id: str
    name_vi: str
    pattern: Pattern
    equipment: tuple[str, ...]


# nnkienn: mang theo phiên bản để chỉ áp dụng lựa chọn cho đúng bài đã xem
@dataclass(frozen=True)
class ExerciseAlternatives:
    plan_id: UUID
    revision: int
    day: date
    alternatives: tuple[ExerciseAlternative, ...]


# nnkienn: chiếu trạng thái đã lưu thành dữ liệu cho cả web và app
def workout_view(day: date, plan_id: UUID, state: Workout) -> TodayWorkout:
    status = state.phase()
    exercise = state.items[state.position] if status in ("exercise", "rest") else None
    return TodayWorkout(
        day, status, plan_id, state.initial_plan_revision + state.revision, exercise,
        state.position + 1 if exercise else 0, len(state.items), state.completed_sets(),
        state.rest_started_at, state.effort, state.stopped, state.swapped, state.skipped,
    )


# nnkienn: xác thực chuyển bước, ghi hiệp và kết thúc buổi theo thao tác thực
def advance_workout(
    workout: Workout, action: Action, now: datetime, effort: Effort | None,
) -> Workout:
    phase = workout.phase()
    match action, phase:
        case "start", "ready":
            return workout
        case "record_set", "exercise":
            item = workout.items[workout.position]
            updated = replace(item, sets_completed=item.sets_completed + 1)
            items = list(workout.items)
            items[workout.position] = updated
            return replace(workout, items=tuple(items), rest_started_at=now)
        case "resume", "rest":
            return replace(workout, rest_started_at=None)
        case "next", "exercise" | "rest":
            return replace(workout, position=workout.position + 1, rest_started_at=None)
        case "finish", "effort":
            if effort is not None or workout.completed_sets() == 0:
                return replace(workout, effort=effort, finished_at=now)
    raise HealthConflict("Buổi tập đã đổi bước. Hãy tải lại để tiếp tục.")
