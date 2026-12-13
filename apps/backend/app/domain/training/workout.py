from collections.abc import Iterable
from dataclasses import dataclass, replace
from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Literal
from uuid import UUID

from app.domain.errors import HealthConflict
from app.domain.health.profile import Setting
from app.domain.training.catalog import ImageCredit
from app.domain.training.exercises import Joint, Pattern
from app.domain.training.progression import Prescription, SetLog

Effort = Literal[1, 2, 3]
Pain = Literal["urgent", "ongoing", "knee", "back", "shoulder"]
PrimaryAction = Literal["start", "record_set", "resume", "next", "finish"]
Action = Literal[PrimaryAction, "end_early", "report_pain", "swap_exercise"]
Phase = Literal[
    "no_plan", "rest_day", "no_exercises", "ready", "exercise", "rest", "effort", "complete",
    "ended", "skipped", "stopped",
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
    prescription: Prescription | None = None
    sets: tuple[SetLog, ...] = ()
    elapsed_seconds: float | None = None
    load_reason: str | None = None
    previous_sets: tuple[SetLog, ...] = ()
    needs_initial_load: bool = False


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
    past_exercises: tuple[WorkoutExercise, ...] = ()
    pain_reports: int | None = None
    started_at: datetime | None = None
    exercise_started_at: datetime | None = None
    skipped_on: date | None = None
    ended_early: bool = False

    # nnkienn: đếm cả bài đã bỏ qua trước vị trí hiện tại
    def untrained_count(self) -> int:
        return sum(item.sets_completed == 0 for item in self.items)

    # nnkienn: phân biệt số buổi làm một phần trong tổng số buổi đã tập
    def is_partial(self) -> bool:
        return self.phase() == "complete" and (self.ended_early or any(
            item.sets_completed < (item.prescription.sets if item.prescription else 1)
            for item in self.items
        ))

    # nnkienn: xác định bước theo nhật ký thay vì yêu cầu frontend suy luận
    def phase(self) -> Phase:
        if self.stopped:
            return "stopped"
        if self.skipped_on:
            return "skipped"
        if self.finished_at:
            return "complete" if self.completed_sets() > 0 else "ended"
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

    # nnkienn: không suy ra số lần chính xác từ các bản ghi đau trước khi có bộ đếm
    def pain_report_count(self) -> int | None:
        if self.pain_reports is not None:
            return self.pain_reports
        return None if self.pain_exercise_ids or self.painful_joints or self.stopped in (
            "pain", "urgent",
        ) else 0


# nnkienn: giữ số thực tế của một hiệp, độc lập với mức tập trong lộ trình
@dataclass(frozen=True)
class PersonalRecord:
    exercise_id: str
    name_vi: str
    day: date
    reps: int
    weight_kg: float | None

    # nnkienn: ưu tiên hiệp có tạ, bài không dùng tạ chỉ so số lần
    def score(self) -> tuple[bool, Decimal]:
        return self.weight_kg is not None, Decimal(str(self.weight_kg or 1)) * self.reps


# nnkienn: xét cả bài trước khi đổi, giữ ngày đạt đầu tiên khi bằng kỷ lục
def personal_records(history: dict[date, list[Workout]]) -> dict[str, PersonalRecord]:
    best: dict[str, PersonalRecord] = {}
    for day in sorted(history):
        for workout in history[day]:
            for item in (*workout.past_exercises, *workout.items):
                for entry in item.sets:
                    record = PersonalRecord(
                        item.exercise_id, item.name_vi, day, entry.reps, entry.weight_kg,
                    )
                    previous = best.get(item.exercise_id)
                    if previous is None or record.score() > previous.score():
                        best[item.exercise_id] = record
    return best


# nnkienn: ngày có ít nhất một buổi hoàn tất theo nhật ký
def completed_workout_days(history: dict[date, list[Workout]]) -> tuple[date, ...]:
    return tuple(day for day, sessions in history.items()
                 if any(session.phase() == "complete" for session in sessions))


# nnkienn: dùng chung số ngày hoàn tất trong tuần cho Hôm nay và tổng kết buổi
def week_completed(today: date, completed_days: Iterable[date]) -> int:
    start = today - timedelta(days=today.weekday())
    return len({day for day in completed_days if start <= day <= today})


# nnkienn: bài trong danh sách xem trước, kèm minh họa từ kho bài
@dataclass(frozen=True)
class WorkoutPreviewExercise:
    exercise_id: str
    name_vi: str
    prescription: Prescription | None
    image_url: str | None
    image_credit: ImageCredit | None


# nnkienn: thông tin hiển thị trước khi bắt đầu buổi tập
@dataclass(frozen=True)
class WorkoutPreview:
    setting: Setting
    session_number: int
    session_count: int
    exercises: tuple[WorkoutPreviewExercise, ...]


# nnkienn: ngày và nội dung buổi tập kế tiếp trong lộ trình
@dataclass(frozen=True)
class NextWorkout:
    day: date
    preview: WorkoutPreview


# nnkienn: chỉ một điểm đáng nhớ, số liệu hiệp có thật khi so cùng bài
@dataclass(frozen=True)
class WorkoutHighlight:
    kind: Literal["first_workout", "beat_previous", "returned_exercise", "ended_early", "none"]
    exercise_id: str | None = None
    name_vi: str | None = None
    previous_day: date | None = None
    previous_sets: tuple[SetLog, ...] = ()
    sets: tuple[SetLog, ...] = ()


# nnkienn: tổng kết tách số liệu thực tế khỏi lịch dự kiến
@dataclass(frozen=True)
class WorkoutCompletion:
    completed_exercises: int
    completed_sets: int
    ended_early: bool
    highlight: WorkoutHighlight
    garden_change: Literal["workout_goal_completed", "none"]
    week_completed: int
    week_planned: int
    next_session: NextWorkout | None


# nnkienn: lấy lần tập thật gần nhất, kể cả hiệp trước khi đổi bài
def previous_exercises(
    history: list[tuple[date, Workout]],
) -> dict[str, tuple[date, WorkoutExercise]]:
    previous = {}
    for day, workout in history:
        for item in (*workout.past_exercises, *workout.items):
            if item.sets_completed and item.exercise_id not in workout.pain_exercise_ids:
                previous[item.exercise_id] = day, item
    return previous


# nnkienn: chỉ so buổi đủ chi tiết, cùng số hiệp và không giảm số lần hay mức tạ
def beat_previous(item: WorkoutExercise, previous: WorkoutExercise) -> bool:
    if len(item.sets) != item.sets_completed or len(previous.sets) != previous.sets_completed:
        return False
    if item.sets_completed != previous.sets_completed:
        return False
    return item.sets != previous.sets and all(
        (now.weight_kg is None) == (old.weight_kg is None)
        and (now.weight_kg or 0) >= (old.weight_kg or 0) and now.reps >= old.reps
        for now, old in zip(item.sets, previous.sets)
    )


# nnkienn: ưu tiên kết thúc sớm, buổi đầu, tiến bộ rồi mới đến bài đã gặp
def workout_highlight(
    workout: Workout, history: list[tuple[date, Workout]],
) -> WorkoutHighlight:
    if workout.phase() != "complete" or workout.pain_exercise_ids:
        return WorkoutHighlight("none")
    if workout.ended_early:
        return WorkoutHighlight("ended_early")
    if not history:
        return WorkoutHighlight("first_workout")
    previous = previous_exercises(history)
    highlight = WorkoutHighlight("none")
    for item in (*workout.past_exercises, *workout.items):
        if not item.sets_completed or item.exercise_id not in previous:
            continue
        day, old = previous[item.exercise_id]
        if beat_previous(item, old):
            return WorkoutHighlight("beat_previous", item.exercise_id, item.name_vi,
                                    day, old.sets, item.sets)
        highlight = WorkoutHighlight("returned_exercise", item.exercise_id, item.name_vi, day)
    return highlight


# nnkienn: tính tuần theo lịch thực tế, không cộng buổi kết thúc không có hiệp
def workout_completion(
    day: date, workout: Workout, history: list[tuple[date, Workout]],
    week_planned: int, upcoming: NextWorkout | None, goal_already_done: bool,
) -> WorkoutCompletion:
    trained = {item.exercise_id for item in (*workout.past_exercises, *workout.items)
               if item.sets_completed}
    completed = workout.phase() == "complete"
    previous_count = week_completed(day, (old for old, _ in history))
    return WorkoutCompletion(
        len(trained), workout.completed_sets(), workout.ended_early,
        workout_highlight(workout, history),
        "workout_goal_completed" if completed and not goal_already_done else "none",
        previous_count + int(completed), week_planned, upcoming,
    )


# nnkienn: hợp đồng trả trạng thái hiện tại và bản xem trước khi được yêu cầu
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
    preview: WorkoutPreview | None = None
    next: NextWorkout | None = None
    pull_forward_session_id: UUID | None = None
    primary_action: PrimaryAction | None = None
    remaining_sets: int | None = None
    untrained_count: int = 0
    completion: WorkoutCompletion | None = None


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
    remaining = None
    primary: PrimaryAction | None = None
    if exercise:
        exercise = replace(exercise, needs_initial_load=(
            exercise.prescription is None and exercise.sets_completed == 0
        ))
        if exercise.prescription:
            remaining = max(0, exercise.prescription.sets - exercise.sets_completed)
        if status == "exercise":
            primary = "record_set"
        elif remaining == 0:
            primary = "finish" if state.position + 1 == len(state.items) else "next"
        else:
            primary = "resume"
    elif status == "ready":
        primary = "start"
    elif status == "effort":
        primary = "finish"
    return TodayWorkout(
        day, status, plan_id, state.initial_plan_revision + state.revision, exercise,
        state.position + 1 if exercise else 0, len(state.items), state.completed_sets(),
        state.rest_started_at, state.effort, state.stopped, state.swapped, state.skipped,
        primary_action=primary, remaining_sets=remaining, untrained_count=state.untrained_count(),
    )


# nnkienn: xác thực chuyển bước, ghi hiệp và kết thúc buổi theo thao tác thực
def advance_workout(
    workout: Workout, action: Action, now: datetime, effort: Effort | None,
    set_log: SetLog | None = None, initial_load: Prescription | None = None,
) -> Workout:
    phase = workout.phase()
    # Nút kết thúc ở bài cuối vẫn đi qua bước đánh giá mức mệt.
    if (action == "finish" and phase == "rest" and effort is None
            and workout.position + 1 == len(workout.items)):
        action = "next"
    match action, phase:
        case "start", "ready":
            return replace(workout, started_at=now, exercise_started_at=now)
        case "record_set", "exercise":
            item = workout.items[workout.position]
            if initial_load is not None and (item.prescription or item.sets_completed):
                raise HealthConflict("Chỉ đặt mức tập ban đầu ở hiệp đầu của bài chưa có mức.")
            elapsed = item.elapsed_seconds
            if workout.exercise_started_at is not None:
                seconds = (now - workout.exercise_started_at).total_seconds()
                elapsed = (elapsed or 0) + max(0, seconds)
            updated = replace(
                item, sets_completed=item.sets_completed + 1, elapsed_seconds=elapsed,
                prescription=item.prescription or initial_load,
                sets=item.sets + (set_log,) if set_log is not None else item.sets,
            )
            items = list(workout.items)
            items[workout.position] = updated
            return replace(workout, items=tuple(items), rest_started_at=now)
        case "resume", "rest":
            return replace(workout, rest_started_at=None, exercise_started_at=now)
        case "end_early", "exercise" | "rest":
            return replace(workout, ended_early=True, finished_at=now, effort=effort,
                           rest_started_at=None, exercise_started_at=None)
        case "next", "exercise" | "rest":
            return replace(
                workout, position=workout.position + 1,
                rest_started_at=None, exercise_started_at=now,
            )
        case "finish", "effort":
            if effort is not None or workout.completed_sets() == 0:
                return replace(workout, effort=effort, finished_at=now)
    raise HealthConflict("Buổi tập đã đổi bước. Hãy tải lại để tiếp tục.")
