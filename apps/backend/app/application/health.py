from collections.abc import Awaitable, Callable
from dataclasses import replace
from datetime import UTC, date, datetime, timedelta
from urllib.parse import urlsplit
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from app.application.ai_preferences import AIBackup
from app.application.authorization import authorize, needs_health_verification
from app.application.exercise_agent import select_exercise_tool
from app.application.exercise_questions import ExerciseAnswer, ExerciseQuestions
from app.application.exercise_swaps import (
    CHANGE_EXPLANATION,
    exercise_alternatives,
    replace_painful_exercises,
    swap_current_exercise,
    training_progress,
)
from app.application.health_profile import (
    HEALTH_CONSENT_VERSION,
    effective_targets,
    require_consent,
    require_health,
)
from app.application.plan_selection import recommend_plan
from app.domain import exercises, nutrition
from app.domain.auth import Actor, UIMode
from app.domain.catalog import CatalogExercise
from app.domain.errors import HealthConflict, InvalidAuthInput, InvalidProfile, NotFound
from app.domain.exercises import TrainingConstraints
from app.domain.health import (
    HealthProfile,
    HealthStatus,
    OnboardingStage,
    Plan,
    PlanItem,
    PlanSession,
    Screening,
    ScreeningAnswers,
    SessionSchedule,
    body_profile,
)
from app.domain.nutrition import Targets
from app.domain.planning import build_slots
from app.domain.ports.health import HealthStore
from app.domain.ports.llm import LLMClient
from app.domain.safety import URGENT_ADVICE, evaluate_screening, has_urgent_signal
from app.domain.training import Prescription, SetLog
from app.domain.workout import (
    Action,
    Effort,
    ExerciseAlternative,
    ExerciseAlternatives,
    Pain,
    TodayWorkout,
    Workout,
    WorkoutExercise,
    advance_workout,
    workout_view,
)

NO_EXERCISE = "Chưa có bài phù hợp cho phần này."


# nnkienn: thực thi luồng đồng ý, hồ sơ, sàng lọc và lộ trình
class HealthService:
    # nnkienn: giữ model dự phòng riêng để chỉ dùng với payload cho phép gửi
    def __init__(
        self, store: HealthStore, llm: LLMClient | None = None, ai_backup: AIBackup | None = None,
    ) -> None:
        self.store = store
        self.llm = llm
        self.ai_backup = ai_backup

    # nnkienn: kiểm hồ sơ và sự đồng ý trước mỗi lần gọi nhà cung cấp dự phòng
    async def backup_for(self, actor: Actor, profile_id: UUID) -> LLMClient | None:
        if self.ai_backup is not None and await self.ai_backup.allowed_for(actor, profile_id):
            return self.ai_backup.model
        return None

    # nnkienn: trả bước tiếp theo và dữ liệu sức khỏe đã lưu theo quyền phiên
    async def status(self, actor: Actor, profile_id: UUID) -> HealthStatus:
        authorize(actor, "read", profile_id)
        async with self.store.transaction():
            health = await self.store.health_profile(profile_id)
            screening = await self.store.latest_screening(profile_id)
            stage: OnboardingStage = "ready"
            if needs_health_verification(actor):
                stage = "verify_email"
            elif await self.store.consent_version(profile_id) != HEALTH_CONSENT_VERSION:
                stage = "consent"
            elif health is None:
                stage = "profile"
            elif screening is None:
                stage = "screening"
            elif screening.result == "stop":
                stage = "stopped"
            profile = health[0] if health else None
            return HealthStatus(
                stage, HEALTH_CONSENT_VERSION, profile, screening,
                self._recommended_ui_mode(profile) if profile else None,
            )

    # nnkienn: gợi ý từ mức quen dùng điện thoại, dùng tuổi khi người dùng bỏ qua câu hỏi
    @staticmethod
    def _recommended_ui_mode(profile: HealthProfile) -> UIMode:
        if profile.tech_comfort is not None:
            return "simple" if profile.tech_comfort == "limited" else "standard"
        today = datetime.now(ZoneInfo(profile.timezone)).date()
        return "simple" if body_profile(profile, today).age >= 55 else "standard"

    # nnkienn: lưu phiên bản và thời điểm đồng ý trước khi ghi dữ liệu sức khỏe
    async def accept_consent(self, actor: Actor, profile_id: UUID, version: str) -> None:
        authorize(actor, "write_health_consent", profile_id)
        if version != HEALTH_CONSENT_VERSION:
            raise HealthConflict(
                "Phiên bản đồng ý đã thay đổi. Vui lòng đọc lại trước khi tiếp tục."
            )
        async with self.store.transaction():
            await self.store.lock_profile(profile_id)
            await self.store.save_consent(profile_id, version, datetime.now(UTC))

    # nnkienn: chỉ lưu hồ sơ hợp lệ, đủ tuổi và đã đồng ý
    async def save_profile(self, actor: Actor, profile_id: UUID, health: HealthProfile) -> None:
        authorize(actor, "write_health_profile", profile_id)
        try:
            today = datetime.now(ZoneInfo(health.timezone)).date()
        except (ZoneInfoNotFoundError, ValueError) as error:
            raise InvalidProfile("Múi giờ không hợp lệ.") from error
        if body_profile(health, today).age < 18:
            raise InvalidProfile("Nyxara Fit dành cho người từ 18 tuổi.")
        if health.setting == "other" and not health.setting_note:
            raise InvalidProfile("Hãy mô tả nơi bạn thường tập.")
        if any(has_urgent_signal(note) for note in (health.goal_note, health.setting_note) if note):
            raise InvalidProfile(URGENT_ADVICE)
        async with self.store.transaction():
            await self.store.lock_profile(profile_id)
            await require_consent(self.store, profile_id)
            previous = await self.store.health_profile(profile_id)
            if previous is None or previous[0] != health:
                await self.store.save_health_profile(profile_id, health)

    # nnkienn: thay kết quả hiện hành bằng lần sàng lọc mới nhất
    async def screen(self, actor: Actor, profile_id: UUID, answers: ScreeningAnswers) -> Screening:
        authorize(actor, "write_screening", profile_id)
        async with self.store.transaction():
            await self.store.lock_profile(profile_id)
            await require_health(self.store, profile_id)
            result, advice = evaluate_screening(answers)
            outcome = Screening(uuid4(), result, advice, datetime.now(UTC))
            await self.store.save_screening(profile_id, outcome, answers)
            return outcome

    # nnkienn: tính mục tiêu từ hồ sơ đã lưu và ngày địa phương
    async def targets(self, actor: Actor, profile_id: UUID) -> Targets:
        authorize(actor, "read", profile_id)
        async with self.store.transaction():
            health, revision = await require_health(self.store, profile_id)
            today = datetime.now(ZoneInfo(health.timezone)).date()
            return await effective_targets(self.store, profile_id, health, revision, today)

    # nnkienn: chỉ trả lộ trình của dữ liệu và kết quả sàng lọc hiện tại
    async def current_plan(self, actor: Actor, profile_id: UUID) -> Plan | None:
        authorize(actor, "read", profile_id)
        async with self.store.transaction():
            await self.store.lock_profile(profile_id)
            _, _, _, plan = await self._active_plan_locked(profile_id)
            return plan

    # nnkienn: dùng cùng hồ sơ, sàng lọc và tuần địa phương cho lộ trình và nhật ký
    async def _active_plan_locked(
        self, profile_id: UUID
    ) -> tuple[HealthProfile | None, Screening | None, date, Plan | None]:
        saved = await self.store.health_profile(profile_id)
        health = saved[0] if saved else None
        today = datetime.now(ZoneInfo(health.timezone if health else "Asia/Ho_Chi_Minh")).date()
        if await self.store.consent_version(profile_id) != HEALTH_CONSENT_VERSION:
            return None, None, today, None
        screening = await self.store.latest_screening(profile_id)
        if not saved or screening is None or screening.result == "stop":
            return health, screening, today, None
        week = today - timedelta(days=today.weekday())
        plan = await self.store.plan(profile_id, week, saved[1], screening)
        return health, screening, today, self._with_today(plan, today) if plan else None

    # nnkienn: sàng lọc trước khi gọi AI và kiểm tra lại hồ sơ trước khi lưu lộ trình
    async def create_plan(self, actor: Actor, profile_id: UUID) -> Plan:
        authorize(actor, "create_plan", profile_id)
        async with self.store.transaction():
            await self.store.lock_profile(profile_id)
            health, revision = await require_health(self.store, profile_id)
            screening = await self.store.latest_screening(profile_id)
            if screening is None:
                raise HealthConflict("Bạn cần sàng lọc sức khỏe trước khi tạo lộ trình.")
            if screening.result == "stop":
                raise HealthConflict(screening.advice)
            today = datetime.now(ZoneInfo(health.timezone)).date()
            week = today - timedelta(days=today.weekday())
            existing = await self.store.plan(profile_id, week, revision, screening)
            if existing is not None:
                return self._with_today(existing, today)
            nutrition.calc_targets(body_profile(health, today))
            catalog = await self.store.catalog()
            if not catalog:
                raise HealthConflict("Kho bài tập chưa có dữ liệu.")
            history = await self.store.training_workouts(profile_id, week)
            progress = training_progress(history) if screening.result == "ok" else {}
            constraints = TrainingConstraints(
                health.catalog_setting,
                health.equipment,
                health.level,
                health.painful_joints,
                screening.result,
                await self.store.pain_exercise_ids(profile_id),
            )
            library = [entry.exercise for entry in catalog]
            slots = build_slots(health.sessions_per_week, health.level, screening.result)
            candidates = tuple(
                exercises.select_exercises(library, constraints, template) for template in slots
            )

        choices = (
            await recommend_plan(
                self.llm,
                tuple(slot for group in candidates for slot in group),
                constraints,
                health,
                lambda: self.backup_for(actor, profile_id),
            )
            if self.llm or self.ai_backup else {}
        )
        default_explanation = (
            "Bài nhẹ phù hợp với kết quả sàng lọc và dụng cụ bạn có."
            if screening.result == "caution"
            else "Bài phù hợp với nơi tập, dụng cụ và mức tập bạn đã chọn."
        )
        sessions = []
        offset = 0
        for index, results in enumerate(candidates):
            items = []
            for position, slot in enumerate(results):
                if not slot.candidates:
                    items.append(PlanItem(slot.slot.pattern, None, None, NO_EXERCISE, position))
                    continue
                choice = choices.get(position + offset)
                exercise = choice.exercise if choice else slot.candidates[0]
                explanation = choice.explanation if choice else default_explanation
                load = progress.get(exercise.id)
                items.append(PlanItem(
                    slot.slot.pattern, exercise.id, exercise.name_vi, explanation, position,
                    load.next if load else None, load.reason if load else None,
                ))
            day = week + timedelta(days=index * 7 // len(slots))
            sessions.append(PlanSession(day, tuple(items), uuid4()))
            offset += len(results)

        async with self.store.transaction():
            await self.store.lock_profile(profile_id)
            _, latest_revision = await require_health(self.store, profile_id)
            latest_screening = await self.store.latest_screening(profile_id)
            if latest_screening is not None and latest_screening.result == "stop":
                raise HealthConflict(latest_screening.advice)
            today = datetime.now(ZoneInfo(health.timezone)).date()
            if (
                latest_revision != revision
                or latest_screening is None
                or latest_screening.id != screening.id
                or today - timedelta(days=today.weekday()) != week
                or await self.store.pain_exercise_ids(profile_id) != constraints.excluded_ids
            ):
                raise HealthConflict("Thông tin tạo lộ trình đã thay đổi. Vui lòng thử lại.")
            existing = await self.store.plan(profile_id, week, revision, screening)
            if existing is not None:
                return self._with_today(existing, today)
            plan = Plan(uuid4(), week, tuple(sessions), screening.result)
            await self.store.save_plan(profile_id, revision, screening.id, plan)
            return self._with_today(plan, today)

    # nnkienn: chọn buổi hôm nay theo múi giờ đã lưu của hồ sơ
    @staticmethod
    def _with_today(plan: Plan, today: date) -> Plan:
        session = next((session for session in plan.sessions if session.day == today), None)
        if session is not None:
            session = replace(
                session, items=tuple(item for item in session.items if item.exercise_id is not None)
            )
        return replace(plan, today_session=session)

    # nnkienn: tìm đúng buổi hiện hành của hồ sơ và giữ nguyên buổi đã có hoạt động
    async def _editable_session(
        self, profile_id: UUID, session_id: UUID,
    ) -> tuple[HealthProfile, date, Plan, PlanSession, frozenset[date]]:
        await self.store.lock_profile(profile_id)
        health, screening, today, plan = await self._active_plan_locked(profile_id)
        if health is None or plan is None:
            if screening is not None and screening.result == "stop":
                raise HealthConflict(screening.advice)
            raise HealthConflict("Chưa có lộ trình hiện hành để chỉnh sửa.")
        session = next((session for session in plan.sessions if session.id == session_id), None)
        if session is None:
            raise NotFound("Không tìm thấy buổi tập trong lộ trình hiện hành.")
        logged_days = await self.store.workout_days(
            profile_id, today, plan.week_start + timedelta(days=6),
        )
        if session.day < today or session.day in logged_days:
            raise HealthConflict("Chỉ chỉnh được buổi sắp tới hoặc buổi hôm nay chưa bắt đầu.")
        return health, today, plan, session, logged_days

    # nnkienn: tính cửa sổ dời buổi từ lịch hiện hành và mọi nhật ký của hồ sơ
    @staticmethod
    def _session_schedule(
        today: date, plan: Plan, session: PlanSession, logged_days: frozenset[date],
    ) -> SessionSchedule:
        busy = logged_days | {item.day for item in plan.sessions}
        dates = (plan.week_start + timedelta(days=offset) for offset in range(7))
        available = tuple(day for day in dates if day >= today and day not in busy)
        return SessionSchedule(plan.id, plan.revision, session.id, session.day, available)

    # nnkienn: trả danh sách ngày đích hợp lệ để người dùng xem trước khi dời
    async def schedule_options(
        self, actor: Actor, profile_id: UUID, session_id: UUID,
    ) -> SessionSchedule:
        authorize(actor, "edit_plan", profile_id)
        async with self.store.transaction():
            _, today, plan, session, logged_days = await self._editable_session(
                profile_id, session_id,
            )
            return self._session_schedule(today, plan, session, logged_days)

    # nnkienn: dời buổi chưa bắt đầu trong cùng tuần và từ chối thay đổi từ bản xem cũ
    async def reschedule_session(
        self, actor: Actor, profile_id: UUID, session_id: UUID, revision: int, new_day: date,
    ) -> Plan:
        authorize(actor, "edit_plan", profile_id)
        async with self.store.transaction():
            _, today, plan, session, logged_days = await self._editable_session(
                profile_id, session_id,
            )
            if plan.revision != revision:
                raise HealthConflict("Lộ trình vừa thay đổi. Hãy tải lại để tiếp tục.")
            if session.day == new_day:
                return plan
            schedule = self._session_schedule(today, plan, session, logged_days)
            if new_day not in schedule.available_days:
                raise HealthConflict("Hãy chọn một ngày còn trống trong tuần hiện tại.")
            await self.store.reschedule(plan.id, session.id, new_day)
            sessions = tuple(sorted((
                replace(item, day=new_day) if item.id == session.id else item
                for item in plan.sessions
            ), key=lambda item: item.day))
            return self._with_today(replace(plan, sessions=sessions, revision=revision + 1), today)

    # nnkienn: đọc ô chính xác của lịch và trả danh sách thay thế an toàn theo hồ sơ
    async def _planned_alternatives(
        self, profile_id: UUID, health: HealthProfile, plan: Plan, session: PlanSession,
        position: int,
    ) -> tuple[PlanItem, tuple[ExerciseAlternative, ...]]:
        current = next((item for item in session.items if item.position == position), None)
        if current is None:
            raise NotFound("Không tìm thấy vị trí bài tập.")
        excluded = await self.store.pain_exercise_ids(profile_id) | frozenset(
            item.exercise_id for item in session.items if item.exercise_id is not None
        )
        choices = exercise_alternatives(
            health, plan.screening, await self.store.catalog(), current.pattern, excluded,
        )
        return current, choices

    # nnkienn: trả phương án an toàn cho bài trong buổi chưa tập
    async def plan_exercise_options(
        self, actor: Actor, profile_id: UUID, session_id: UUID, position: int,
    ) -> ExerciseAlternatives:
        authorize(actor, "edit_plan", profile_id)
        async with self.store.transaction():
            health, _, plan, session, _ = await self._editable_session(profile_id, session_id)
            _, choices = await self._planned_alternatives(
                profile_id, health, plan, session, position,
            )
            return ExerciseAlternatives(plan.id, plan.revision, session.day, choices)

    # nnkienn: tính lại ứng viên tại lúc xác nhận, cập nhật đúng bài được chọn
    async def replace_planned_exercise(
        self, actor: Actor, profile_id: UUID, session_id: UUID, position: int,
        revision: int, exercise_id: str,
    ) -> Plan:
        authorize(actor, "edit_plan", profile_id)
        async with self.store.transaction():
            health, today, plan, session, _ = await self._editable_session(profile_id, session_id)
            if plan.revision != revision:
                raise HealthConflict("Lộ trình vừa thay đổi. Hãy tải lại để tiếp tục.")
            current, choices = await self._planned_alternatives(
                profile_id, health, plan, session, position,
            )
            choice = next((item for item in choices if item.exercise_id == exercise_id), None)
            if choice is None:
                raise HealthConflict("Bài thay thế không còn phù hợp với buổi tập.")
            updated = replace(current, exercise_id=choice.exercise_id, name_vi=choice.name_vi,
                              explanation=CHANGE_EXPLANATION, prescription=None, load_reason=None)
            await self.store.replace_plan_item(plan.id, session.id, updated)
            changed = replace(session, items=tuple(
                updated if item.position == position else item for item in session.items
            ))
            sessions = tuple(changed if item.id == session.id else item for item in plan.sessions)
            return self._with_today(replace(plan, sessions=sessions, revision=revision + 1), today)

    # nnkienn: lấy buổi tập trong ngày từ phiên của chính người đang tập
    async def today_workout(self, actor: Actor) -> TodayWorkout:
        authorize(actor, "read", actor.profile_id)
        async with self.store.transaction():
            await self.store.lock_profile(actor.profile_id)
            view, _, _, _ = await self._workout_locked(actor.profile_id)
            return view

    # nnkienn: chỉ gợi ý đổi bài đang thực hiện sau khi kiểm trạng thái và an toàn
    async def workout_exercise_options(self, actor: Actor) -> ExerciseAlternatives:
        profile_id = actor.profile_id
        authorize(actor, "write_workout", profile_id)
        async with self.store.transaction():
            await self.store.lock_profile(profile_id)
            view, workout, health, plan = await self._workout_locked(profile_id)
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
    ) -> TodayWorkout:
        profile_id = actor.profile_id
        authorize(actor, "write_workout", profile_id)
        async with self.store.transaction():
            await self.store.lock_profile(profile_id)
            view, workout, health, plan = await self._workout_locked(profile_id)
            if view.status == "stopped":
                return view
            emergency = action == "report_pain" and pain == "urgent"
            if (
                workout is None or health is None or plan is None or plan.id != plan_id
                or view.day != day or (view.revision != revision and not emergency)
            ):
                raise HealthConflict("Buổi tập đã thay đổi. Hãy tải lại để tiếp tục.")
            now = datetime.now(UTC)
            if action == "report_pain":
                if pain is None or view.status not in ("exercise", "rest"):
                    raise HealthConflict("Hãy mở bài đang tập trước khi báo đau.")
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
                workout = swap_current_exercise(workout, choice)
            else:
                workout = advance_workout(
                    replace(workout, swapped=False, skipped=False), action, now, effort,
                    set_log, initial_load,
                )
            workout = replace(workout, revision=workout.revision + 1)
            await self.store.save_workout(plan.id, day, workout, now)
            return workout_view(day, plan.id, workout)

    # nnkienn: đưa lộ trình cũ vào buổi tập và giữ trạng thái dừng đã ghi trong ngày
    async def _workout_locked(
        self, profile_id: UUID
    ) -> tuple[TodayWorkout, Workout | None, HealthProfile | None, Plan | None]:
        health, screening, day, plan = await self._active_plan_locked(profile_id)
        stop = await self.store.workout_stop(profile_id, day) if health else None
        if stop or screening and screening.result == "stop":
            return TodayWorkout(day, "stopped", stopped=stop or "screening"), None, health, plan
        if plan is None:
            return TodayWorkout(day, "no_plan"), None, health, None
        if plan.today_session is None:
            return TodayWorkout(day, "rest_day"), None, health, plan
        workout = await self.store.workout(plan.id, day)
        if workout is None:
            excluded = await self.store.pain_exercise_ids(profile_id)
            items = tuple(
                WorkoutExercise(item.pattern, item.exercise_id, item.name_vi, item.explanation,
                                prescription=item.prescription)
                for item in plan.today_session.items
                if item.exercise_id and item.name_vi and item.exercise_id not in excluded
            )
            if not items:
                return TodayWorkout(day, "no_exercises"), None, health, plan
            workout = Workout(items, initial_plan_revision=plan.revision)
        return workout_view(day, plan.id, workout), workout, health, plan

    # nnkienn: chỉ quản trị viên đã xác thực hai bước mới xem liên kết chưa duyệt
    async def review_catalog(self, actor: Actor) -> list[CatalogExercise]:
        authorize(actor, "admin", actor.profile_id)
        async with self.store.transaction():
            return await self.store.catalog()

    # nnkienn: duyệt hoặc gỡ hiển thị liên kết mà không gửi yêu cầu đến URL
    async def review_video(
        self, actor: Actor, exercise_id: str, url: str, approved: bool
    ) -> CatalogExercise:
        authorize(actor, "admin", actor.profile_id)
        if url:
            try:
                parts = urlsplit(url)
                valid = (
                    parts.scheme == "https"
                    and bool(parts.hostname)
                    and not parts.username
                    and not parts.password
                    and not any(char.isspace() or ord(char) < 32 or char == "\\" for char in url)
                )
            except ValueError:
                valid = False
            if not valid:
                raise InvalidAuthInput("Hãy nhập liên kết HTTPS hợp lệ.")
        elif approved:
            raise InvalidAuthInput("Cần có liên kết video để duyệt.")
        async with self.store.transaction():
            if not await self.store.save_video_review(exercise_id, url or None, approved):
                raise NotFound("Không tìm thấy bài tập.")
            entry = await self.store.exercise(exercise_id)
            if entry is None:
                raise NotFound("Không tìm thấy bài tập.")
            return entry

    # nnkienn: lấy chi tiết bài từ cùng kho dùng để lên lộ trình
    async def exercise(self, actor: Actor, exercise_id: str) -> CatalogExercise:
        authorize(actor, "read", actor.profile_id)
        async with self.store.transaction():
            entry = await self.store.exercise(exercise_id)
            if entry is None:
                raise NotFound("Không tìm thấy bài tập.")
            return entry

    # nnkienn: trả lịch hôm nay từ lộ trình lưu sẵn cho cả chat và hỏi đáp
    async def today_plan_answer(self, actor: Actor) -> ExerciseAnswer:
        plan = await self.current_plan(actor, actor.profile_id)
        session = plan.today_session if plan else None
        names = ", ".join(item.name_vi for item in session.items if item.name_vi) \
            if session else ""
        if not names:
            return ExerciseAnswer("answered", "Hôm nay bạn chưa có bài tập trong lộ trình.")
        return ExerciseAnswer("answered", f"Buổi tập hôm nay gồm {names}.")

    # nnkienn: kiểm quyền và dấu hiệu khẩn cấp trước khi cấp lượt hỏi Ollama
    async def answer_exercise_question(
        self,
        actor: Actor,
        question: str,
        exercise_id: str | None,
        knowledge: ExerciseQuestions | None,
        limit: Callable[[str], Awaitable[None]] | None,
    ) -> ExerciseAnswer:
        authorize(actor, "chat", actor.profile_id)
        if has_urgent_signal(question):
            return ExerciseAnswer("urgent", URGENT_ADVICE)
        if knowledge is None:
            return ExerciseAnswer("unavailable", "Hỏi đáp bài tập tạm thời chưa khả dụng.")
        if limit is not None:
            await limit(str(actor.profile_id))
        tool = (await select_exercise_tool(knowledge.router, question, exercise_id)
                if knowledge.router is not None else "lookup_guide")
        if tool == "abstain":
            return ExerciseAnswer(
                "insufficient", "Mình có thể trả lời về bài tập hoặc buổi hôm nay."
            )
        if tool == "today_plan":
            return await self.today_plan_answer(actor)
        async with self.store.transaction():
            catalog = await self.store.catalog()
        if exercise_id and not any(entry.exercise.id == exercise_id for entry in catalog):
            raise NotFound("Không tìm thấy bài tập.")
        return await knowledge.answer(
            question, catalog, exercise_id, compare=tool == "compare_guides",
            backup=lambda: self.backup_for(actor, actor.profile_id),
        )
