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
from app.application.training.training_plan import Plan, PlanSession, active_plan_locked
from app.domain.auth.accounts import Actor
from app.domain.errors import HealthConflict, NotFound
from app.domain.health.profile import HealthProfile
from app.domain.ports.health import HealthStore
from app.domain.tracking import ACTIVE_MINUTES
from app.domain.training.catalog import ExerciseGuide
from app.domain.training.progression import Prescription, SetLog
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
                        prescription=item.prescription, load_reason=item.load_reason)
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
            return exercise_history(exercise_id, entry.timed, today, sessions)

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

    # nnkienn: lấy lịch sử cho phản hồi đọc và ghi, không chép hiệp buổi trước vào nhật ký
    async def _response(
        self, profile_id: UUID, view: TodayWorkout, workout: Workout | None,
        health: HealthProfile | None, plan: Plan | None, preview: bool,
    ) -> TodayWorkout:
        terminal = view.status in ("complete", "ended")
        if health and plan and (preview or terminal or view.status in ("rest_day", "skipped")):
            today = workout if preview and (
                view.primary_action == "start" or view.status == "rest"
            ) else None
            view = await self._with_preview(
                profile_id, view, today, health, plan, preview or terminal,
            )
        if view.exercise:
            key = view.exercise.exercise_id
            history = await self.store.training_workouts(profile_id, view.day, key)
            previous = previous_exercises(history).get(key)
            if previous:
                timed = bool(view.exercise.prescription and view.exercise.prescription.hold_seconds)
                sets = tuple(s for s in previous[1].sets if (s.reps or s.seconds)
                             and timed == bool(s.seconds))
                exercise = replace(view.exercise, previous_sets=sets)
                return replace(view, exercise=exercise)
        if terminal and workout and workout.finished_at:
            history = await self.store.training_workouts(profile_id, view.day)
            minutes = await self.store.activity_minutes_before(
                profile_id, view.day, workout.finished_at,
            )
            return replace(view, completion=workout_completion(
                view.day, workout, history, len(plan.sessions) if plan else 0, view.next,
                minutes >= ACTIVE_MINUTES,
            ))
        return view

    # nnkienn: dùng dữ liệu đã khóa cho bản xem trước ngày tập và ngày kế tiếp
    async def _with_preview(
        self, profile_id: UUID, view: TodayWorkout, today: Workout | None,
        health: HealthProfile, plan: Plan, preview_next: bool,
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
        guides = {entry.exercise.id: entry.guide for entry in await self.store.catalog()}
        if today:
            view = replace(view, preview=self._preview(health, plan, view.day, today.items, guides))
        if upcoming:
            session, items = upcoming
            view = replace(view, next=NextWorkout(
                session.day, self._preview(health, plan, session.day, items, guides),
            ))
        return view

    # nnkienn: dùng chung minh họa, vị trí buổi và liều tập trong bản xem trước
    @staticmethod
    def _preview(
        health: HealthProfile, plan: Plan, day: date, items: tuple[WorkoutExercise, ...],
        guides: dict[str, ExerciseGuide],
    ) -> WorkoutPreview:
        exercises = []
        for item in items:
            guide = guides.get(item.exercise_id)
            exercises.append(WorkoutPreviewExercise(
                item.exercise_id, item.name_vi, item.prescription,
                guide.image_url if guide else None, guide.image_credit if guide else None,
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
            else:
                workout = advance_workout(
                    replace(workout, swapped=False, skipped=False), action, now, effort,
                    set_log, initial_load,
                )
            workout = replace(workout, revision=workout.revision + 1)
            await self.store.save_workout(plan.id, day, workout, now)
            view = workout_view(day, plan.id, workout)
            return await self._response(profile_id, view, workout, health, plan, preview)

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
