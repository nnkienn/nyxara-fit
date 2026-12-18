from dataclasses import replace
from datetime import UTC, date, datetime, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from app.application.auth.authorization import authorize
from app.application.health.profile import require_health
from app.application.training.exercise_swaps import (
    exercise_alternatives,
    replace_painful_exercises,
    swap_current_exercise,
)
from app.application.training.training_plan import (
    ADDED_EXPLANATION,
    Plan,
    PlanSession,
    active_plan_locked,
)
from app.domain.auth.accounts import Actor
from app.domain.errors import HealthConflict, NotFound
from app.domain.health.profile import HealthProfile
from app.domain.ports.health import HealthStore
from app.domain.tracking import ACTIVE_MINUTES
from app.domain.training.catalog import ExerciseGuide
from app.domain.training.progression import INITIAL_HOLD, Prescription, SetLog
from app.domain.training.workout import (
    Action,
    Effort,
    ExerciseAlternative,
    ExerciseAlternatives,
    ExerciseHistory,
    NextWorkout,
    Pain,
    TodayWorkout,
    Workout,
    WorkoutExercise,
    WorkoutPreview,
    WorkoutPreviewExercise,
    advance_workout,
    exercise_history,
    previous_exercises,
    workout_completion,
    workout_view,
)


# nnkienn: chọn cùng các bài có thể tập cho buổi hôm nay và buổi kế tiếp
def workout_items(session: PlanSession, excluded: frozenset[str]) -> tuple[WorkoutExercise, ...]:
    return tuple(
        WorkoutExercise(item.pattern, item.exercise_id, item.name_vi, item.explanation,
                        prescription=item.prescription, load_reason=item.load_reason,
                        name_en=item.name_en, explanation_en=item.explanation_en)
        for item in session.items
        if item.exercise_id and item.name_vi and item.exercise_id not in excluded
    )


# nnkienn: tìm buổi gần nhất sau ngày địa phương có ít nhất một bài có thể tập
def select_next_workout(
    plan: Plan, today: date, excluded: frozenset[str],
) -> tuple[PlanSession, tuple[WorkoutExercise, ...]] | None:
    for session in sorted(plan.sessions, key=lambda session: session.day):
        if session.day > today and session.status == "upcoming" and (
            items := workout_items(session, excluded)
        ):
            return session, items
    return None


# nnkienn: điều phối buổi tập trong ngày và ghi thao tác theo phiên
class TodayWorkoutService:
    # nnkienn: dùng kho lộ trình và nhật ký trong cùng giao dịch
    def __init__(self, store: HealthStore) -> None:
        self.store = store

    # nnkienn: buổi kế tiếp dùng cùng lượt chọn đã loại bài được báo đau
    async def next_workout(
        self, actor: Actor,
    ) -> tuple[PlanSession, tuple[WorkoutExercise, ...]] | None:
        profile_id = actor.profile_id
        authorize(actor, "read", profile_id)
        async with self.store.transaction():
            await self.store.lock_profile(profile_id)
            view, _, _, plan = await self.workout_locked(profile_id)
            if plan is None or view.status == "stopped":
                return None
            excluded = await self.store.pain_exercise_ids(profile_id)
            return select_next_workout(plan, view.day, excluded)

    # nnkienn: chỉ lấy hiệp đã hoàn tất của chủ phiên theo múi giờ hồ sơ
    async def history(self, actor: Actor, exercise_id: str) -> ExerciseHistory:
        profile_id = actor.profile_id
        authorize(actor, "read_report", profile_id)
        async with self.store.transaction():
            health, _ = await require_health(self.store, profile_id)
            entry = await self.store.exercise(exercise_id)
            if entry is None:
                raise NotFound("Không tìm thấy bài tập.")
            today = datetime.now(ZoneInfo(health.timezone)).date()
            sessions = await self.store.training_workouts(
                profile_id, today + timedelta(days=1), exercise_id,
            )
            result = exercise_history(exercise_id, entry.timed, today, sessions)
            if (
                result.personal_record
                and not result.personal_record.name_en
                and entry.exercise.name_en
            ):
                return replace(
                    result,
                    personal_record=replace(
                        result.personal_record, name_en=entry.exercise.name_en,
                    ),
                )
            return result

    # nnkienn: lấy buổi tập trong ngày từ phiên của chính người đang tập
    async def today_workout(
        self, actor: Actor, preview: bool = False, *, mark_active: bool = False,
    ) -> TodayWorkout:
        authorize(actor, "read", actor.profile_id)
        async with self.store.transaction():
            await self.store.lock_profile(actor.profile_id)
            view, workout, health, plan = await self.workout_locked(actor.profile_id)
            if mark_active and health:
                await self.store.mark_active(actor.profile_id, view.day)
            return await self._response(actor.profile_id, view, workout, health, plan, preview)

    # nnkienn: lấy lịch sử, ảnh, bước hướng dẫn và tên tiếng Anh cho phản hồi đọc/ghi
    async def _response(
        self, profile_id: UUID, view: TodayWorkout, workout: Workout | None,
        health: HealthProfile | None, plan: Plan | None, preview: bool,
    ) -> TodayWorkout:
        view = replace(view, server_now=datetime.now(UTC))
        terminal = view.status in ("complete", "ended")
        catalog_entries = await self.store.catalog()
        by_id = {entry.exercise.id: entry for entry in catalog_entries}
        if view.session_exercises:
            view = replace(view, session_exercises=tuple(
                replace(
                    item,
                    name_en=item.name_en or (
                        by_id[item.exercise_id].exercise.name_en
                        if item.exercise_id in by_id else None
                    ),
                )
                for item in view.session_exercises
            ))
        if health and plan and (preview or terminal or view.status in ("rest_day", "skipped")):
            today = workout if preview and (
                view.primary_action == "start" or view.status == "rest"
            ) else None
            view = await self._with_preview(
                profile_id, view, today, health, plan, preview or terminal, by_id=by_id,
            )
        if view.exercise:
            key = view.exercise.exercise_id
            entry = by_id.get(key)
            exercise = view.exercise
            if entry:
                exercise = replace(
                    exercise,
                    name_en=exercise.name_en or entry.exercise.name_en,
                    image_url=entry.guide.image_url,
                    steps=entry.guide.steps,
                    steps_en=entry.guide.steps_en,
                    common_mistake=entry.guide.common_mistake,
                    common_mistake_en=entry.guide.common_mistake_en,
                )
            history = await self.store.training_workouts(profile_id, view.day, key)
            previous = previous_exercises(history).get(key)
            if previous:
                timed = bool(exercise.prescription and exercise.prescription.hold_seconds)
                sets = tuple(s for s in previous[1].sets if (s.reps or s.seconds)
                             and timed == bool(s.seconds))
                exercise = replace(exercise, previous_sets=sets)
            return replace(view, exercise=exercise)
        if terminal and workout and workout.finished_at:
            history = await self.store.training_workouts(profile_id, view.day)
            minutes = await self.store.activity_minutes_before(
                profile_id, view.day, workout.finished_at,
            )
            completion = workout_completion(
                view.day, workout, history, len(plan.sessions) if plan else 0, view.next,
                minutes >= ACTIVE_MINUTES,
            )
            hl = completion.highlight
            if hl.exercise_id and not hl.name_en and hl.exercise_id in by_id:
                hl = replace(hl, name_en=by_id[hl.exercise_id].exercise.name_en)
            records = tuple(
                replace(
                    r,
                    name_en=r.name_en or (
                        by_id[r.exercise_id].exercise.name_en if r.exercise_id in by_id else None
                    ),
                )
                for r in completion.new_records
            )
            return replace(view, completion=replace(completion, highlight=hl, new_records=records))
        return view

    # nnkienn: dùng dữ liệu đã khóa cho bản xem trước ngày tập và ngày kế tiếp
    async def _with_preview(
        self, profile_id: UUID, view: TodayWorkout, today: Workout | None,
        health: HealthProfile, plan: Plan, preview_next: bool,
        *, by_id: dict | None = None,
    ) -> TodayWorkout:
        upcoming = None
        if view.status in ("rest_day", "no_exercises", "complete", "ended", "skipped"):
            upcoming = select_next_workout(
                plan, view.day, await self.store.pain_exercise_ids(profile_id),
            )
            if upcoming and plan.can_pull_forward(upcoming[0], view.day):
                view = replace(view, pull_forward_session_id=upcoming[0].id, revision=plan.revision)
            if not preview_next:
                return view
        if not today and not upcoming:
            return view
        if by_id is None:
            by_id = {entry.exercise.id: entry for entry in await self.store.catalog()}
        guides = {key: entry.guide for key, entry in by_id.items()}
        names_en = {key: entry.exercise.name_en for key, entry in by_id.items()}
        if today:
            view = replace(
                view, preview=self._preview(health, plan, view.day, today.items, guides, names_en),
            )
        if upcoming:
            session, items = upcoming
            view = replace(view, next=NextWorkout(
                session.day,
                self._preview(health, plan, session.day, items, guides, names_en),
            ))
        return view

    # nnkienn: dùng chung minh họa, vị trí buổi và liều tập trong bản xem trước
    @staticmethod
    def _preview(
        health: HealthProfile, plan: Plan, day: date, items: tuple[WorkoutExercise, ...],
        guides: dict[str, ExerciseGuide], names_en: dict[str, str | None] | None = None,
    ) -> WorkoutPreview:
        exercises = []
        for item in items:
            guide = guides.get(item.exercise_id)
            en = item.name_en or (names_en.get(item.exercise_id) if names_en else None)
            exercises.append(WorkoutPreviewExercise(
                item.exercise_id, item.name_vi, item.prescription,
                guide.image_url if guide else None, guide.image_credit if guide else None, en,
            ))
        session_number = next(
            i for i, session in enumerate(plan.sessions, 1) if session.day == day
        )
        return WorkoutPreview(health.setting, session_number, len(plan.sessions), tuple(exercises))

    # nnkienn: chỉ gợi ý đổi bài đang thực hiện sau khi kiểm trạng thái và an toàn
    async def workout_exercise_options(self, actor: Actor) -> ExerciseAlternatives:
        profile_id = actor.profile_id
        authorize(actor, "write_workout", profile_id)
        async with self.store.transaction():
            await self.store.lock_profile(profile_id)
            view, workout, health, plan = await self.workout_locked(profile_id)
            if workout is None or health is None or plan is None:
                raise HealthConflict("Hãy mở bài đang tập trước khi đổi bài.")
            choices = await self._workout_alternatives(profile_id, workout, health, plan)
            return ExerciseAlternatives(plan.id, view.revision, view.day, choices)

    # nnkienn: giữ giới hạn khớp đã báo đau và tránh chọn lại bài có trong buổi
    async def _workout_alternatives(
        self, profile_id: UUID, workout: Workout, health: HealthProfile, plan: Plan,
    ) -> tuple[ExerciseAlternative, ...]:
        if workout.phase() not in ("exercise", "rest"):
            raise HealthConflict("Hãy mở bài đang tập trước khi đổi bài.")
        excluded = await self.store.pain_exercise_ids(profile_id) | frozenset(
            item.exercise_id for item in workout.items
        )
        pattern = workout.items[workout.position].pattern
        return exercise_alternatives(
            health, plan.screening, await self.store.catalog(), pattern, excluded,
            workout.painful_joints,
        )

    # nnkienn: kiểm revision và ngày trước khi ghi, tránh lặp hiệp khi gửi lại
    async def update_workout(
        self,
        actor: Actor,
        plan_id: UUID,
        day: date,
        revision: int,
        action: Action,
        effort: Effort | None = None,
        pain: Pain | None = None,
        exercise_id: str | None = None,
        set_log: SetLog | None = None,
        initial_load: Prescription | None = None,
        expected_pain_exercise_id: str | None = None,
        preview: bool = False,
        position: int | None = None,
        set_index: int | None = None,
    ) -> TodayWorkout:
        profile_id = actor.profile_id
        authorize(actor, "write_workout", profile_id)
        async with self.store.transaction():
            await self.store.lock_profile(profile_id)
            view, workout, health, plan = await self.workout_locked(profile_id)
            if view.status == "stopped":
                return view
            if (action == "record_set" and set_log and set_log.client_id and workout
                    and view.plan_id == plan_id and view.day == day
                    and any(entry.client_id == set_log.client_id
                            for item in (*workout.past_exercises, *workout.items)
                            for entry in item.sets)):
                return await self._response(profile_id, view, workout, health, plan, preview)
            emergency = action == "report_pain" and pain == "urgent"
            if (
                view.status == "complete" or workout is None or health is None or plan is None
                or plan.id != plan_id
                or view.day != day or (view.revision != revision and not emergency)
            ):
                raise HealthConflict("Buổi tập đã thay đổi. Hãy tải lại để tiếp tục.")
            now = datetime.now(UTC)
            if action == "report_pain":
                if pain is None or view.status not in ("exercise", "rest"):
                    raise HealthConflict("Hãy mở bài đang tập trước khi báo đau.")
                workout = replace(workout, exercise_started_at=now)
                affected = workout.items[workout.position].exercise_id
                if expected_pain_exercise_id is not None and affected != expected_pain_exercise_id:
                    raise HealthConflict("Bài đang tập đã thay đổi. Hãy tải lại để tiếp tục.")
                report_count = workout.pain_report_count()
                if pain in ("urgent", "ongoing"):
                    workout = replace(
                        workout, stopped="urgent" if pain == "urgent" else "pain",
                        rest_started_at=None, finished_at=now,
                        pain_exercise_ids=workout.pain_exercise_ids | {affected},
                    )
                else:
                    workout = replace_painful_exercises(
                        workout, pain, health, plan.screening, await self.store.catalog(),
                        await self.store.pain_exercise_ids(profile_id),
                    )
                workout = replace(
                    workout, pain_reports=None if report_count is None else report_count + 1,
                )
            elif action == "swap_exercise":
                choices = await self._workout_alternatives(profile_id, workout, health, plan)
                choice = next((item for item in choices if item.exercise_id == exercise_id), None)
                if choice is None:
                    raise HealthConflict("Bài thay thế không còn phù hợp với buổi tập.")
                workout = replace(swap_current_exercise(workout, choice), exercise_started_at=now)
            elif action == "add_exercise":
                if not exercise_id or view.status not in ("ready", "exercise", "rest", "effort"):
                    raise HealthConflict("Không thể thêm bài vào buổi tập này.")
                if any(item.exercise_id == exercise_id for item in workout.items):
                    raise HealthConflict("Bài này đã có trong buổi tập hôm nay.")
                entry = await self.store.exercise(exercise_id)
                if entry is None:
                    raise NotFound("Không tìm thấy bài tập.")
                added = WorkoutExercise(
                    entry.exercise.pattern,
                    entry.exercise.id,
                    entry.exercise.name_vi,
                    ADDED_EXPLANATION,
                    prescription=INITIAL_HOLD if entry.timed else None,
                    name_en=entry.exercise.name_en,
                )
                workout = replace(workout, items=workout.items + (added,))
            else:
                workout = advance_workout(
                    replace(workout, swapped=False, skipped=False), action, now, effort,
                    set_log, initial_load, position=position, set_index=set_index,
                )
            workout = replace(workout, revision=workout.revision + 1)
            await self.store.save_workout(plan.id, day, workout, now)
            view = workout_view(day, plan.id, workout)
            return await self._response(profile_id, view, workout, health, plan, preview)

    # nnkienn: mở lại buổi tập trong ngày khi người dùng xác nhận bấm nhầm nút dừng báo đau
    async def clear_stopped(self, actor: Actor, preview: bool = False) -> TodayWorkout:
        profile_id = actor.profile_id
        authorize(actor, "write_workout", profile_id)
        async with self.store.transaction():
            await self.store.lock_profile(profile_id)
            health, screening, day, _ = await active_plan_locked(self.store, profile_id)
            if screening and screening.result == "stop":
                raise HealthConflict("Hãy làm theo hướng dẫn ở kết quả sàng lọc trước khi tập.")
            logged = await self.store.workouts_on(profile_id, day) if health else {}
            stopped_records = [
                (logged_plan_id, record)
                for logged_plan_id, record in logged.items()
                if record.stopped in ("urgent", "pain")
            ]
            if not stopped_records:
                raise HealthConflict("Buổi tập hôm nay không ở trạng thái dừng do báo đau.")
            now = datetime.now(UTC)
            for logged_plan_id, record in stopped_records:
                affected = (
                    record.items[record.position].exercise_id
                    if record.position < len(record.items)
                    else None
                )
                pain_reports = (
                    max(0, record.pain_reports - 1) if record.pain_reports is not None else 0
                )
                pain_ids = record.pain_exercise_ids - ({affected} if affected else set())
                restored = replace(
                    record,
                    stopped=None,
                    finished_at=None,
                    exercise_started_at=now,
                    pain_reports=pain_reports,
                    pain_exercise_ids=pain_ids,
                    revision=record.revision + 1,
                )
                await self.store.save_workout(logged_plan_id, day, restored, now)
            view, workout, health, plan = await self.workout_locked(profile_id)
            return await self._response(profile_id, view, workout, health, plan, preview)

    # nnkienn: mở lại buổi tập đã kết thúc trong ngày, giữ nguyên toàn bộ hiệp đã ghi
    async def reopen_workout(self, actor: Actor, preview: bool = False) -> TodayWorkout:
        profile_id = actor.profile_id
        authorize(actor, "write_workout", profile_id)
        async with self.store.transaction():
            await self.store.lock_profile(profile_id)
            view, workout, health, plan = await self.workout_locked(profile_id)
            if view.status == "stopped":
                raise HealthConflict("Buổi tập đang dừng vì lý do an toàn.")
            if view.status not in ("complete", "ended") or workout is None or view.plan_id is None:
                raise HealthConflict("Chỉ mở lại được buổi tập đã kết thúc hôm nay.")
            if not workout.items:
                raise HealthConflict("Buổi tập hôm nay không còn bài nào để mở lại.")
            now = datetime.now(UTC)
            next_position = next(
                (
                    idx
                    for idx, item in enumerate(workout.items)
                    if item.sets_completed < (item.prescription.sets if item.prescription else 1)
                ),
                0,
            )
            reopened = replace(
                workout,
                position=next_position,
                finished_at=None,
                ended_early=False,
                effort=None,
                rest_started_at=None,
                exercise_started_at=now,
                revision=workout.revision + 1,
            )
            await self.store.save_workout(view.plan_id, view.day, reopened, now)
            restored_view = workout_view(view.day, view.plan_id, reopened)
            return await self._response(profile_id, restored_view, reopened, health, plan, preview)

    # nnkienn: đưa lộ trình cũ vào buổi tập và giữ trạng thái dừng đã ghi trong ngày
    async def workout_locked(
        self, profile_id: UUID
    ) -> tuple[TodayWorkout, Workout | None, HealthProfile | None, Plan | None]:
        health, screening, day, plan = await active_plan_locked(self.store, profile_id)
        logged = await self.store.workouts_on(profile_id, day) if health else {}
        reasons = {record.stopped for record in logged.values()}
        stop = "urgent" if "urgent" in reasons else "pain" if "pain" in reasons else None
        if stop or screening and screening.result == "stop":
            return TodayWorkout(day, "stopped", stopped=stop or "screening"), None, health, plan
        for plan_id, record in logged.items():
            if record.phase() == "complete":
                return workout_view(day, plan_id, record), record, health, plan
        if plan is None:
            return TodayWorkout(day, "no_plan"), None, health, None
        if plan.today_session is None:
            return TodayWorkout(day, "rest_day"), None, health, plan
        if plan.today_session.status == "skipped":
            return TodayWorkout(day, "skipped", plan.id, plan.revision), None, health, plan
        workout = logged.get(plan.id)
        if workout is None:
            excluded = await self.store.pain_exercise_ids(profile_id)
            items = workout_items(plan.today_session, excluded)
            if not items:
                return TodayWorkout(day, "no_exercises"), None, health, plan
            workout = Workout(items, initial_plan_revision=plan.revision)
        return workout_view(day, plan.id, workout), workout, health, plan
