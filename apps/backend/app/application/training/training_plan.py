from collections.abc import Awaitable, Callable
from dataclasses import dataclass, replace
from datetime import UTC, date, datetime, timedelta
from functools import partial
from typing import Literal, get_args
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from app.application.ai_calls import local_result
from app.application.auth.authorization import authorize
from app.application.health.ai_preferences import AIBackup
from app.application.health.profile import HEALTH_CONSENT_VERSION, require_health
from app.application.training.exercise_swaps import (
    CHANGE_EXPLANATION,
    LoadChange,
    exercise_alternatives,
    training_progress,
)
from app.application.training.plan_selection import recommend_plan
from app.domain.auth.accounts import Actor
from app.domain.errors import HealthConflict, NotFound
from app.domain.health.profile import (
    HealthProfile,
    PlanItem,
    Screening,
    SessionSchedule,
    body_profile,
)
from app.domain.health.profile import Plan as StoredPlan
from app.domain.health.profile import PlanSession as StoredSession
from app.domain.nutrition.targets import calc_targets
from app.domain.ports.health import HealthStore
from app.domain.ports.llm import LLMClient
from app.domain.training.exercises import Pattern, TrainingConstraints, select_exercises
from app.domain.training.plan_store import PlanStore
from app.domain.training.planning import build_slots
from app.domain.training.progression import Prescription
from app.domain.training.workout import ExerciseAlternative, ExerciseAlternatives

NO_EXERCISE = "Chưa có bài phù hợp cho phần này."
CANNOT_MOVE = "Buổi này đã bắt đầu hoặc tuần này không còn ngày trống."
STALE_PLAN = "Lộ trình vừa thay đổi. Hãy tải lại để tiếp tục."
ADDED_EXPLANATION = "Bài bạn tự thêm, đã lọc theo hồ sơ, sàng lọc và dụng cụ."
MAX_SESSION_ITEMS = 8

SessionStatus = Literal["done", "ended", "skipped", "missed", "today", "upcoming"]
CalendarDayStatus = Literal["done", "ended", "skipped", "missed", "today", "upcoming", "rest"]


# nnkienn: một ô trên lịch tuần 7 ngày gồm cả ngày nghỉ do backend tổng hợp sẵn
@dataclass(frozen=True)
class CalendarDay:
    day: date
    status: CalendarDayStatus
    is_today: bool
    session_id: UUID | None = None
    exercise_count: int = 0


# nnkienn: chỉ gắn trạng thái khi đã biết ngày địa phương và nhật ký của hồ sơ
@dataclass(frozen=True, kw_only=True)
class PlanSession(StoredSession):
    status: SessionStatus
    can_reschedule: bool
    can_undo_skip: bool
    exercise_count: int = 0


# nnkienn: bắt buộc trạng thái trong cả lịch tuần và buổi hôm nay trả cho ứng dụng
@dataclass(frozen=True, kw_only=True)
class Plan(StoredPlan):
    available_days: tuple[date, ...]
    sessions: tuple[PlanSession, ...]
    today_session: PlanSession | None = None
    load_changes: tuple[LoadChange, ...] = ()
    calendar_days: tuple[CalendarDay, ...] = ()
    default_day: date | None = None

    # nnkienn: chỉ kéo buổi chưa tập về ngày trống hoặc ngày vừa chủ động chọn nghỉ
    def can_pull_forward(self, session: PlanSession, today: date) -> bool:
        return session.status == "upcoming" and session.editable and (
            today in self.available_days
            or (self.today_session is not None and self.today_session.can_undo_skip)
        )


# nnkienn: buổi đã hoàn thành luôn được ghi nhận, kể cả ngay hôm nay
def session_status(
    day: date, today: date, completed: bool, ended: bool = False,
) -> SessionStatus:
    if completed:
        return "done"
    if ended:
        return "ended"
    if day < today:
        return "missed"
    return "today" if day == today else "upcoming"


# nnkienn: chọn buổi hôm nay và đánh dấu buổi còn sửa được theo nhật ký của hồ sơ
async def with_today(
    store: HealthStore, profile_id: UUID, plan: StoredPlan, today: date,
    *, include_changes: bool = True, progress: dict[str, LoadChange] | None = None,
) -> Plan:
    start = plan.week_start
    logged = await store.workout_days(profile_id, start, start + timedelta(days=6))
    busy = set(logged) | {item.day for item in plan.sessions}
    dates = (start + timedelta(days=offset) for offset in range(7))
    available = tuple(day for day in dates if day >= today and day not in busy)
    sessions = []
    for item in plan.sessions:
        phases = logged.get(item.day, set())
        skipped_on = None
        record = await store.workout(plan.id, item.day) if phases else None
        if "skipped" in phases:
            skipped_on = record.skipped_on if record else None
            phases = phases - {"skipped"}
        unlocked = not phases and skipped_on is None
        logged_by_exercise = {
            logged_item.exercise_id: logged_item
            for logged_item in (record.items if record else ())
        }
        enriched_items = tuple(
            replace(
                entry,
                prescription=entry.prescription or logged_item.prescription,
                sets_completed=logged_item.sets_completed,
                logged_sets=logged_item.sets,
            )
            if entry.exercise_id and (logged_item := logged_by_exercise.get(entry.exercise_id))
            else entry
            for entry in item.items
        )
        sessions.append(PlanSession(
            item.day, enriched_items, item.id,
            editable=item.day >= today and unlocked,
            can_reschedule=bool(available) and unlocked,
            can_undo_skip=skipped_on == today and not phases,
            status="skipped" if skipped_on else session_status(
                item.day, today, "complete" in phases, "ended" in phases,
            ),
            exercise_count=sum(entry.exercise_id is not None for entry in enriched_items),
        ))
    session = next((session for session in sessions if session.day == today), None)
    if session is not None:
        session = replace(
            session, items=tuple(item for item in session.items if item.exercise_id is not None)
        )
    changes = ()
    if include_changes and plan.screening == "ok":
        if progress is None:
            progress = training_progress(await store.training_workouts(profile_id, start))
        applied = {(item.exercise_id, item.prescription, item.load_reason)
                   for slot in sessions for item in slot.items if item.load_reason}
        changes = tuple(
            change for key, change in progress.items()
            if (key, change.decision.next, change.decision.reason) in applied
            or (change.decision.action == "swap"
                and change.previous_day >= start - timedelta(days=7))
        )
    by_day = {item.day: item for item in sessions}
    calendar = tuple(
        CalendarDay(
            day=cal_day,
            status=by_day[cal_day].status if cal_day in by_day else "rest",
            is_today=(
                cal_day == today or (cal_day in by_day and by_day[cal_day].status == "today")
            ),
            session_id=by_day[cal_day].id if cal_day in by_day else None,
            exercise_count=by_day[cal_day].exercise_count if cal_day in by_day else 0,
        )
        for offset in range(7)
        for cal_day in (start + timedelta(days=offset),)
    )
    default_session = next((item for item in sessions if item.editable), None) or (
        sessions[0] if sessions else None
    )
    return Plan(plan.id, start, plan.screening, sessions=tuple(sessions), today_session=session,
                load_changes=changes,
                revision=plan.revision, available_days=available,
                calendar_days=calendar,
                default_day=default_session.day if default_session else None)


# nnkienn: dùng cùng hồ sơ, sàng lọc và tuần địa phương cho lộ trình và nhật ký
async def active_plan_locked(
    store: HealthStore, profile_id: UUID, *, include_changes: bool = False,
) -> tuple[HealthProfile | None, Screening | None, date, Plan | None]:
    saved = await store.health_profile(profile_id)
    health = saved[0] if saved else None
    today = datetime.now(ZoneInfo(health.timezone if health else "Asia/Ho_Chi_Minh")).date()
    if await store.consent_version(profile_id) != HEALTH_CONSENT_VERSION:
        return None, None, today, None
    screening = await store.latest_screening(profile_id)
    if not saved or screening is None or screening.result == "stop":
        return health, screening, today, None
    week = today - timedelta(days=today.weekday())
    plan = await store.plan(profile_id, week, saved[1], screening)
    return health, screening, today, (
        await with_today(store, profile_id, plan, today, include_changes=include_changes)
        if plan else None
    )


# nnkienn: đọc, tạo và chỉnh sửa lộ trình tập theo tuần
class TrainingPlanService:
    # nnkienn: dùng kho lộ trình và model khi được cấu hình
    def __init__(
        self, store: PlanStore, llm: LLMClient | None = None, ai_backup: AIBackup | None = None,
    ) -> None:
        self.store = store
        self.llm = llm
        self.ai_backup = ai_backup

    # nnkienn: chỉ trả lộ trình của dữ liệu và kết quả sàng lọc hiện tại
    async def current_plan(self, actor: Actor, profile_id: UUID) -> Plan | None:
        authorize(actor, "read", profile_id)
        async with self.store.transaction():
            await self.store.lock_profile(profile_id)
            _, _, _, plan = await active_plan_locked(self.store, profile_id, include_changes=True)
            return plan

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
                return await with_today(self.store, profile_id, existing, today)
            calc_targets(body_profile(health, today))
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
            remaining = 7 - today.weekday()
            slots = build_slots(
                min(health.sessions_per_week, remaining), health.level, screening.result,
            )
            candidates = tuple(
                select_exercises(catalog, constraints, template) for template in slots
            )

        choices = (
            await recommend_plan(
                self.llm,
                tuple(slot for group in candidates for slot in group),
                constraints,
                health,
                partial(self.ai_backup.backup_for, actor, profile_id) if self.ai_backup else None,
            )
            if self.llm or self.ai_backup else {}
        )
        if not choices:
            local_result("plan", "exercise_selection_v2")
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
                change = progress.get(exercise.id)
                load = change.decision if change else None
                initial = slot.initial_load(exercise.id)
                if load and bool(initial) != bool(load.next.hold_seconds):
                    load = None
                dose = load.next if load else initial
                items.append(PlanItem(
                    slot.slot.pattern, exercise.id, exercise.name_vi, explanation, position,
                    dose, load.reason if load else None, name_en=exercise.name_en,
                ))
            day = today + timedelta(days=index * remaining // len(slots))
            sessions.append(StoredSession(day, tuple(items), uuid4()))
            offset += len(results)

        async with self.store.transaction():
            await self.store.lock_profile(profile_id)
            _, latest_revision = await require_health(self.store, profile_id)
            latest_screening = await self.store.latest_screening(profile_id)
            if latest_screening is not None and latest_screening.result == "stop":
                raise HealthConflict(latest_screening.advice)
            if (
                latest_revision != revision
                or latest_screening is None
                or latest_screening.id != screening.id
                or datetime.now(ZoneInfo(health.timezone)).date() != today
                or await self.store.pain_exercise_ids(profile_id) != constraints.excluded_ids
            ):
                raise HealthConflict("Thông tin tạo lộ trình đã thay đổi. Vui lòng thử lại.")
            existing = await self.store.plan(profile_id, week, revision, screening)
            if existing is not None:
                return await with_today(self.store, profile_id, existing, today)
            plan = StoredPlan(uuid4(), week, tuple(sessions), screening.result)
            await self.store.save_plan(profile_id, revision, screening.id, plan)
            return await with_today(self.store, profile_id, plan, today, progress=progress)

    # nnkienn: tìm đúng buổi hiện hành của hồ sơ và giữ nguyên buổi đã có hoạt động
    async def _editable_session(
        self, profile_id: UUID, session_id: UUID, *, moving: bool = False, undo_skip: bool = False,
    ) -> tuple[HealthProfile, date, Plan, PlanSession]:
        await self.store.lock_profile(profile_id)
        health, screening, today, plan = await active_plan_locked(self.store, profile_id)
        if health is None or plan is None:
            if screening is not None and screening.result == "stop":
                raise HealthConflict(screening.advice)
            raise HealthConflict("Chưa có lộ trình hiện hành để chỉnh sửa.")
        session = next((session for session in plan.sessions if session.id == session_id), None)
        if session is None:
            raise NotFound("Không tìm thấy buổi tập trong lộ trình hiện hành.")
        if undo_skip and not session.can_undo_skip:
            raise HealthConflict("Chỉ hoàn tác được trong ngày bạn chọn nghỉ.")
        if not moving and not undo_skip and not session.editable:
            raise HealthConflict("Chỉ chỉnh được buổi sắp tới hoặc buổi hôm nay chưa bắt đầu.")
        return health, today, plan, session

    # nnkienn: nghỉ chủ động không đổi ngày, hoàn tác trong ngày bấm theo giờ hồ sơ
    async def set_session_rest(
        self, actor: Actor, profile_id: UUID, session_id: UUID, revision: int, skipped: bool,
    ) -> Plan:
        authorize(actor, "edit_plan", profile_id)
        async with self.store.transaction():
            _, today, plan, session = await self._editable_session(
                profile_id, session_id, undo_skip=not skipped,
            )
            if plan.revision != revision:
                raise HealthConflict(STALE_PLAN)
            await self.store.set_session_rest(
                plan.id, session.day, today if skipped else None, datetime.now(UTC),
            )
            return await with_today(
                self.store, profile_id, replace(plan, revision=revision + 1), today,
            )

    # nnkienn: trả danh sách ngày đích hợp lệ để người dùng xem trước khi dời
    async def schedule_options(
        self, actor: Actor, profile_id: UUID, session_id: UUID,
    ) -> SessionSchedule:
        authorize(actor, "edit_plan", profile_id)
        async with self.store.transaction():
            _, _, plan, session = await self._editable_session(
                profile_id, session_id, moving=True,
            )
            if not session.can_reschedule:
                raise HealthConflict(CANNOT_MOVE)
            return SessionSchedule(
                plan.id, plan.revision, session.id, session.day, plan.available_days,
            )

    # nnkienn: dời buổi chưa bắt đầu trong cùng tuần và từ chối thay đổi từ bản xem cũ
    async def reschedule_session(
        self, actor: Actor, profile_id: UUID, session_id: UUID, revision: int, new_day: date,
    ) -> Plan:
        authorize(actor, "edit_plan", profile_id)
        async with self.store.transaction():
            _, today, plan, session = await self._editable_session(
                profile_id, session_id, moving=True,
            )
            if plan.revision != revision:
                raise HealthConflict(STALE_PLAN)
            swap = (
                plan.today_session if actor.profile_id == profile_id and new_day == today
                and plan.can_pull_forward(session, today) else None
            )
            if not swap and not session.can_reschedule:
                raise HealthConflict(CANNOT_MOVE)
            if session.day == new_day and new_day >= today:
                return plan
            if not swap and new_day not in plan.available_days:
                raise HealthConflict("Hãy chọn một ngày còn trống trong tuần hiện tại.")
            days = {session.id: new_day}
            if swap:
                days[swap.id] = session.day
            await self.store.reschedule(plan.id, session, new_day, swap.id if swap else None)
            sessions = tuple(sorted((
                replace(item, day=days.get(item.id, item.day)) for item in plan.sessions
            ), key=lambda item: item.day))
            return await with_today(
                self.store, profile_id,
                replace(plan, sessions=sessions, revision=revision + 1), today,
            )

    # nnkienn: đọc ô chính xác của lịch và trả danh sách thay thế an toàn theo hồ sơ
    async def _planned_alternatives(
        self, profile_id: UUID, health: HealthProfile, plan: Plan, session: PlanSession,
        position: int,
    ) -> tuple[PlanItem, tuple[ExerciseAlternative, ...]]:
        current = _item_at(session, position)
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
            health, _, plan, session = await self._editable_session(profile_id, session_id)
            _, choices = await self._planned_alternatives(
                profile_id, health, plan, session, position,
            )
            return ExerciseAlternatives(plan.id, plan.revision, session.day, choices)

    # nnkienn: khung chung sửa bài trong buổi chưa tập, đối chiếu phiên bản rồi ghi cả buổi
    async def _edit_items(
        self, actor: Actor, profile_id: UUID, session_id: UUID, revision: int,
        edit: Callable[[HealthProfile, Plan, PlanSession], Awaitable[tuple[PlanItem, ...]]],
    ) -> Plan:
        authorize(actor, "edit_plan", profile_id)
        async with self.store.transaction():
            health, today, plan, session = await self._editable_session(profile_id, session_id)
            if plan.revision != revision:
                raise HealthConflict(STALE_PLAN)
            items = tuple(
                replace(item, position=index)
                for index, item in enumerate(await edit(health, plan, session))
            )
            if not any(item.exercise_id for item in items):
                raise HealthConflict("Buổi tập cần giữ ít nhất một bài.")
            await self.store.save_session_items(plan.id, session.id, items)
            changed = replace(session, items=items)
            sessions = tuple(changed if item.id == session.id else item for item in plan.sessions)
            return await with_today(
                self.store, profile_id,
                replace(plan, sessions=sessions, revision=revision + 1), today,
            )

    # nnkienn: tính lại ứng viên tại lúc xác nhận, cập nhật đúng bài được chọn
    async def replace_planned_exercise(
        self, actor: Actor, profile_id: UUID, session_id: UUID, position: int,
        revision: int, exercise_id: str,
    ) -> Plan:
        # nnkienn: chỉ nhận bài còn nằm trong danh sách thay thế an toàn
        async def edit(health: HealthProfile, plan: Plan, session: PlanSession):
            current, choices = await self._planned_alternatives(
                profile_id, health, plan, session, position,
            )
            choice = next((item for item in choices if item.exercise_id == exercise_id), None)
            if choice is None:
                raise HealthConflict("Bài thay thế không còn phù hợp với buổi tập.")
            updated = replace(current, exercise_id=choice.exercise_id, name_vi=choice.name_vi,
                              name_en=choice.name_en,
                              explanation=CHANGE_EXPLANATION, explanation_en=None,
                              prescription=choice.prescription, load_reason=None)
            return tuple(updated if item.position == position else item for item in session.items)

        return await self._edit_items(actor, profile_id, session_id, revision, edit)

    # nnkienn: người dùng tự đặt số hiệp, số lần và mức tạ cho một bài đã lên lịch
    async def set_prescription(
        self, actor: Actor, profile_id: UUID, session_id: UUID, position: int,
        revision: int, prescription: Prescription,
    ) -> Plan:
        # nnkienn: chỉ đổi mốc tải của bài có thật ở vị trí đã xem
        async def edit(_: HealthProfile, __: Plan, session: PlanSession):
            current = _item_at(session, position)
            if current.exercise_id is None:
                raise HealthConflict(NO_EXERCISE)
            if current.prescription and current.prescription.hold_seconds:
                raise HealthConflict("Bài này tính bằng giây.")
            return tuple(
                replace(item, prescription=prescription, load_reason=None)
                if item.position == position else item for item in session.items
            )

        return await self._edit_items(actor, profile_id, session_id, revision, edit)

    # nnkienn: bỏ một bài khỏi buổi, phần kiểm tra chung giữ lại ít nhất một bài
    async def remove_planned_exercise(
        self, actor: Actor, profile_id: UUID, session_id: UUID, position: int, revision: int,
    ) -> Plan:
        # nnkienn: xoá đúng vị trí đang hiển thị
        async def edit(_: HealthProfile, __: Plan, session: PlanSession):
            _item_at(session, position)
            return tuple(item for item in session.items if item.position != position)

        return await self._edit_items(actor, profile_id, session_id, revision, edit)

    # nnkienn: đổi thứ tự bài theo hoán vị đủ các vị trí hiện có
    async def reorder_planned_exercises(
        self, actor: Actor, profile_id: UUID, session_id: UUID, order: list[int], revision: int,
    ) -> Plan:
        # nnkienn: từ chối thứ tự thiếu, trùng hoặc lấy từ bản xem cũ
        async def edit(_: HealthProfile, __: Plan, session: PlanSession):
            items = {item.position: item for item in session.items}
            if sorted(order) != sorted(items):
                raise HealthConflict(STALE_PLAN)
            return tuple(items[position] for position in order)

        return await self._edit_items(actor, profile_id, session_id, revision, edit)

    # nnkienn: bài có thể thêm vào buổi, lọc đủ chống chỉ định như khi đổi bài
    async def _addable_exercises(
        self, profile_id: UUID, health: HealthProfile, plan: Plan, session: PlanSession,
    ) -> tuple[ExerciseAlternative, ...]:
        excluded = await self.store.pain_exercise_ids(profile_id) | frozenset(
            item.exercise_id for item in session.items if item.exercise_id is not None
        )
        catalog = await self.store.catalog()
        return tuple(
            choice for pattern in get_args(Pattern)
            for choice in exercise_alternatives(health, plan.screening, catalog, pattern, excluded)
        )

    # nnkienn: trả các bài được phép thêm để người dùng chọn trước khi ghi
    async def addition_options(
        self, actor: Actor, profile_id: UUID, session_id: UUID,
    ) -> ExerciseAlternatives:
        authorize(actor, "edit_plan", profile_id)
        async with self.store.transaction():
            health, _, plan, session = await self._editable_session(profile_id, session_id)
            choices = await self._addable_exercises(profile_id, health, plan, session)
            return ExerciseAlternatives(plan.id, plan.revision, session.day, choices)

    # nnkienn: thêm bài vào cuối buổi sau khi tính lại danh sách được phép
    async def add_planned_exercise(
        self, actor: Actor, profile_id: UUID, session_id: UUID, revision: int, exercise_id: str,
    ) -> Plan:
        # nnkienn: chỉ nhận bài còn nằm trong danh sách được phép thêm
        async def edit(health: HealthProfile, plan: Plan, session: PlanSession):
            if len(session.items) >= MAX_SESSION_ITEMS:
                raise HealthConflict(f"Mỗi buổi tối đa {MAX_SESSION_ITEMS} bài.")
            choices = await self._addable_exercises(profile_id, health, plan, session)
            choice = next((item for item in choices if item.exercise_id == exercise_id), None)
            if choice is None:
                raise HealthConflict("Bài này không còn phù hợp để thêm vào buổi tập.")
            return (*session.items, PlanItem(
                choice.pattern, choice.exercise_id, choice.name_vi, ADDED_EXPLANATION,
                len(session.items), choice.prescription, name_en=choice.name_en,
            ))

        return await self._edit_items(actor, profile_id, session_id, revision, edit)


# nnkienn: tìm bài theo vị trí đang hiển thị của buổi
def _item_at(session: PlanSession, position: int) -> PlanItem:
    item = next((item for item in session.items if item.position == position), None)
    if item is None:
        raise NotFound("Không tìm thấy vị trí bài tập.")
    return item
