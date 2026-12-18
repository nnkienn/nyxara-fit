from collections.abc import Iterable
from dataclasses import dataclass, replace
from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Literal
from uuid import UUID

from app.domain.errors import HealthConflict
from app.domain.health.profile import Setting
from app.domain.numbers import round_half_up
from app.domain.training.catalog import ImageCredit, translate_explanation
from app.domain.training.exercises import Joint, Pattern
from app.domain.training.progression import Prescription, SetLog

Effort = Literal[1, 2, 3]
Pain = Literal["urgent", "ongoing", "knee", "back", "shoulder"]
PrimaryAction = Literal["start", "record_set", "resume", "next", "finish"]
Action = Literal[
    PrimaryAction,
    "end_early",
    "report_pain",
    "swap_exercise",
    "select_exercise",
    "delete_set",
    "update_set",
    "add_exercise",
    "remove_exercise",
]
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
    name_en: str | None = None
    explanation_en: str | None = None
    image_url: str | None = None
    steps: tuple[str, ...] = ()
    steps_en: tuple[str, ...] = ()
    common_mistake: str | None = None
    common_mistake_en: str | None = None

    def __post_init__(self) -> None:
        if self.explanation_en is None:
            object.__setattr__(self, "explanation_en", translate_explanation(self.explanation))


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

    # nnkienn: chỉ tập lại buổi trống chưa báo đau, kể cả nhật ký cũ
    def can_restart(self) -> bool:
        return self.phase() == "ended" and bool(self.items) and self.pain_report_count() == 0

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
    seconds: int | None = None
    name_en: str | None = None

    # nnkienn: ưu tiên hiệp có tạ, bài không dùng tạ chỉ so số lần
    def score(self) -> tuple[bool, bool, Decimal]:
        if self.seconds is not None:
            return True, False, Decimal(self.seconds)
        return False, self.weight_kg is not None, Decimal(str(self.weight_kg or 1)) * self.reps


# nnkienn: bỏ lượt chỉ xác nhận đã tập, giữ cả hiệp trước khi đổi bài
def performances(day: date, workout: Workout) -> Iterable[PersonalRecord]:
    for item in (*workout.past_exercises, *workout.items):
        for entry in item.sets:
            if entry.reps or entry.seconds:
                yield PersonalRecord(
                    item.exercise_id, item.name_vi, day, entry.reps, entry.weight_kg,
                    entry.seconds, item.name_en,
                )


# nnkienn: giữ ngày đầu đạt kỷ lục theo đúng đơn vị của bài
def personal_records(
    history: dict[date, list[Workout]],
) -> dict[str, PersonalRecord]:
    best: dict[str, PersonalRecord] = {}
    for day in sorted(history):
        for workout in history[day]:
            for record in performances(day, workout):
                old = best.get(record.exercise_id)
                if old is None or record.score() > old.score():
                    best[record.exercise_id] = record
    return best


# nnkienn: mốc tốt nhất trong ngày và giá trị vẽ theo đúng đơn vị của bài
@dataclass(frozen=True)
class ExercisePoint:
    day: date
    reps: int | None
    weight_kg: float | None
    seconds: int | None
    estimated_1rm: float | None
    value: float


# nnkienn: kỷ lục toàn thời gian tách khỏi cửa sổ biểu đồ
@dataclass(frozen=True)
class ExerciseHistory:
    metric: Literal["seconds", "reps", "estimated_1rm"]
    points: tuple[ExercisePoint, ...]
    personal_record: PersonalRecord | None


# nnkienn: lấy mức tạ lớn nhất mỗi ngày, Epley chỉ dùng cho biểu đồ
def exercise_history(
    exercise_id: str, timed: bool, today: date, history: list[tuple[date, Workout]],
) -> ExerciseHistory:
    daily: dict[date, PersonalRecord] = {}
    best = None
    start = today - timedelta(weeks=12)
    for day, workout in history:
        for record in performances(day, workout):
            if record.exercise_id != exercise_id or timed != (record.seconds is not None):
                continue
            if best is None or record.score() > best.score():
                best = record
            if not start < day <= today:
                continue
            old = daily.get(day)
            if old is None or (record.weight_kg or 0, record.seconds or record.reps) > (
                old.weight_kg or 0, old.seconds or old.reps
            ):
                daily[day] = record
    weighted = any(row.weight_kg for row in daily.values())
    points = []
    for day, row in sorted(daily.items()):
        if weighted and row.weight_kg is None:
            continue
        estimate = None
        if row.weight_kg:
            estimate = round_half_up(Decimal(str(row.weight_kg)) * (30 + row.reps) / 30, 1)
        points.append(ExercisePoint(
            day, row.reps or None, row.weight_kg, row.seconds, estimate,
            estimate or row.seconds or row.reps,
        ))
    return ExerciseHistory(
        "seconds" if timed else "estimated_1rm" if weighted else "reps", tuple(points), best,
    )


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
    name_en: str | None = None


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
    name_en: str | None = None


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
    new_records: tuple[PersonalRecord, ...] = ()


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
        (now.reps or now.seconds) and (old.reps or old.seconds)
        and (now.seconds is None) == (old.seconds is None)
        and (now.seconds or 0) >= (old.seconds or 0)
        and (now.weight_kg is None) == (old.weight_kg is None)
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
                                    day, old.sets, item.sets, item.name_en)
        highlight = WorkoutHighlight(
            "returned_exercise", item.exercise_id, item.name_vi, day, name_en=item.name_en,
        )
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
    records = ()
    if completed and not workout.pain_exercise_ids:
        sessions: dict[date, list[Workout]] = {}
        for old_day, old in history:
            sessions.setdefault(old_day, []).append(old)
        sessions[day] = [workout]
        records = tuple(record for record in personal_records(sessions).values()
                        if record.day == day)
    return WorkoutCompletion(
        len(trained), workout.completed_sets(), workout.ended_early,
        workout_highlight(workout, history),
        "workout_goal_completed" if completed and not goal_already_done else "none",
        previous_count + int(completed), week_planned, upcoming, records,
    )


# nnkienn: tóm tắt từng bài trong buổi để người tập chuyển nhanh giữa các bài
@dataclass(frozen=True)
class SessionExercise:
    exercise_id: str
    name_vi: str
    sets_completed: int
    target_sets: int | None = None
    name_en: str | None = None
    progress_pct: int = 0


# nnkienn: tiến độ tổng hợp của buổi tập do backend tính sẵn
@dataclass(frozen=True)
class SessionProgress:
    completed_sets: int
    target_sets: int
    progress_pct: int
    all_done: bool


WorkoutCtaKind = Literal[
    "create_plan", "no_exercises", "skipped", "rest_day",
    "start", "continue", "done", "ended", "stopped",
]


# nnkienn: hành động và đích điều hướng màn Hôm nay do backend quyết định
@dataclass(frozen=True)
class WorkoutCta:
    active: bool
    destination: Literal["workout", "week"]
    kind: WorkoutCtaKind


# nnkienn: ánh xạ trạng thái buổi tập sang hành động và đích điều hướng chuẩn
def workout_cta(status: Phase) -> WorkoutCta:
    if status == "no_plan":
        return WorkoutCta(False, "workout", "create_plan")
    if status == "no_exercises":
        return WorkoutCta(False, "week", "no_exercises")
    if status == "skipped":
        return WorkoutCta(False, "week", "skipped")
    if status == "rest_day":
        return WorkoutCta(False, "week", "rest_day")
    if status == "ready":
        return WorkoutCta(False, "workout", "start")
    if status in ("exercise", "rest", "effort"):
        return WorkoutCta(True, "workout", "continue")
    if status == "ended":
        return WorkoutCta(False, "workout", "ended")
    if status == "stopped":
        return WorkoutCta(False, "workout", "stopped")
    return WorkoutCta(False, "workout", "done")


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
    session_exercises: tuple[SessionExercise, ...] = ()
    session_progress: SessionProgress | None = None
    cta: WorkoutCta | None = None
    is_last_exercise: bool = False
    can_clear_stop: bool = False
    is_emergency: bool = False
    requires_effort: bool = False
    confirm_advance: bool = False
    server_now: datetime | None = None

    def __post_init__(self) -> None:
        if self.cta is None:
            object.__setattr__(self, "cta", workout_cta(self.status))
        object.__setattr__(
            self, "can_clear_stop", self.status == "stopped" and self.stopped != "screening",
        )
        object.__setattr__(self, "is_emergency", self.stopped == "urgent")
        object.__setattr__(
            self, "requires_effort", self.status == "effort" and self.completed_sets > 0,
        )


# nnkienn: lựa chọn thay cùng nhóm động tác để frontend hiện danh sách đã lọc
@dataclass(frozen=True)
class ExerciseAlternative:
    exercise_id: str
    name_vi: str
    pattern: Pattern
    equipment: tuple[str, ...]
    prescription: Prescription | None = None
    name_en: str | None = None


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
    elif status == "ready" or state.can_restart():
        primary = "start"
    elif status == "effort":
        primary = "finish"
    session_exercises = tuple(
        SessionExercise(
            item.exercise_id,
            item.name_vi,
            item.sets_completed,
            item.prescription.sets if item.prescription else None,
            item.name_en,
            min(100, int(round_half_up(
                Decimal(item.sets_completed) * 100
                / Decimal(item.prescription.sets if item.prescription
                          else (item.sets_completed if item.sets_completed > 0 else 1))
            ))),
        )
        for item in state.items
    ) if status in ("exercise", "rest", "effort") else ()
    session_progress = None
    if session_exercises:
        done_sets = sum(item.sets_completed for item in session_exercises)
        target_sets = sum(
            max(item.target_sets or 1, item.sets_completed) for item in session_exercises
        )
        overall_pct = (
            min(100, int(round_half_up(Decimal(done_sets) * 100 / Decimal(target_sets))))
            if target_sets else 0
        )
        session_progress = SessionProgress(
            done_sets, target_sets, overall_pct, overall_pct >= 100 and done_sets > 0,
        )
    is_last = bool(exercise) and state.position + 1 == len(state.items)
    untrained = state.untrained_count()
    return TodayWorkout(
        day, status, plan_id, state.initial_plan_revision + state.revision, exercise,
        state.position + 1 if exercise else 0, len(state.items), state.completed_sets(),
        state.rest_started_at, state.effort, state.stopped, state.swapped, state.skipped,
        primary_action=primary, remaining_sets=remaining, untrained_count=untrained,
        session_exercises=session_exercises, session_progress=session_progress,
        is_last_exercise=is_last, confirm_advance=is_last and untrained > 0,
    )


# nnkienn: xác thực chuyển bước, ghi hiệp và kết thúc buổi theo thao tác thực
def advance_workout(
    workout: Workout, action: Action, now: datetime, effort: Effort | None,
    set_log: SetLog | None = None, initial_load: Prescription | None = None,
    position: int | None = None, set_index: int | None = None,
) -> Workout:
    phase = workout.phase()
    # Nút kết thúc ở bài cuối vẫn đi qua bước đánh giá mức mệt.
    if (action == "finish" and phase == "rest" and effort is None
            and workout.position + 1 == len(workout.items)):
        action = "next"
    match action, phase:
        case "start", _ if phase == "ready" or workout.can_restart():
            return replace(workout, position=0, started_at=now, exercise_started_at=now,
                           rest_started_at=None, effort=None, finished_at=None, ended_early=False)
        case "record_set", "exercise" | "rest":
            item = workout.items[workout.position]
            if initial_load is not None and (item.prescription or item.sets_completed):
                raise HealthConflict("Chỉ đặt mức tập ban đầu ở hiệp đầu của bài chưa có mức.")
            timed = bool(item.prescription and item.prescription.hold_seconds)
            if timed != bool(set_log and set_log.seconds):
                raise HealthConflict("Hãy ghi đúng đơn vị của bài tập.")
            elapsed = item.elapsed_seconds
            if timed:
                elapsed = (elapsed or 0) + set_log.seconds
            elif workout.exercise_started_at is not None:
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
        case "select_exercise", "ready" | "exercise" | "rest" | "effort":
            if position is None or not 0 <= position < len(workout.items):
                raise HealthConflict("Không tìm thấy bài tập cần chuyển.")
            return replace(
                workout,
                position=position,
                started_at=workout.started_at or now,
                rest_started_at=None,
                exercise_started_at=now,
                finished_at=None,
                ended_early=False,
            )
        case "delete_set", "exercise" | "rest":
            item = workout.items[workout.position]
            if item.sets_completed <= 0:
                raise HealthConflict("Chưa có hiệp nào để xóa.")
            if item.sets:
                idx = len(item.sets) - 1 if set_index is None else set_index
                if not 0 <= idx < len(item.sets):
                    raise HealthConflict("Không tìm thấy hiệp cần xóa.")
                new_sets = item.sets[:idx] + item.sets[idx + 1:]
            else:
                new_sets = ()
            new_count = max(0, item.sets_completed - 1)
            updated = replace(item, sets_completed=new_count, sets=new_sets)
            items = list(workout.items)
            items[workout.position] = updated
            return replace(
                workout,
                items=tuple(items),
                rest_started_at=None if new_count == 0 else workout.rest_started_at,
                exercise_started_at=now if new_count == 0 else workout.exercise_started_at,
            )
        case "update_set", "exercise" | "rest":
            item = workout.items[workout.position]
            if set_index is None or set_log is None or not 0 <= set_index < len(item.sets):
                raise HealthConflict("Không tìm thấy hiệp cần sửa.")
            timed = bool(item.prescription and item.prescription.hold_seconds)
            if timed != bool(set_log.seconds):
                raise HealthConflict("Hãy ghi đúng đơn vị của bài tập.")
            old_set = item.sets[set_index]
            edited = replace(set_log, client_id=old_set.client_id)
            new_sets = item.sets[:set_index] + (edited,) + item.sets[set_index + 1:]
            updated = replace(item, sets=new_sets)
            items = list(workout.items)
            items[workout.position] = updated
            return replace(workout, items=tuple(items))
        case "remove_exercise", "ready" | "exercise" | "rest" | "effort":
            if position is None or not 0 <= position < len(workout.items):
                raise HealthConflict("Không tìm thấy bài tập cần xóa.")
            if len(workout.items) <= 1:
                raise HealthConflict("Buổi tập cần giữ lại ít nhất một bài.")
            removed = workout.items[position]
            remaining = workout.items[:position] + workout.items[position + 1:]
            past = workout.past_exercises + ((removed,) if removed.sets_completed else ())
            prev_sets = workout.previous_sets + removed.sets_completed
            if position < workout.position:
                new_pos = workout.position - 1
            elif position == workout.position:
                new_pos = min(position, len(remaining) - 1)
            else:
                new_pos = workout.position
            same_current = position != workout.position
            return replace(
                workout,
                items=remaining,
                past_exercises=past,
                previous_sets=prev_sets,
                position=new_pos,
                rest_started_at=workout.rest_started_at if same_current else None,
                exercise_started_at=workout.exercise_started_at if same_current else now,
            )
        case "finish", "effort":
            if effort is not None or workout.completed_sets() == 0:
                return replace(workout, effort=effort, finished_at=now)
    raise HealthConflict("Buổi tập đã đổi bước. Hãy tải lại để tiếp tục.")
