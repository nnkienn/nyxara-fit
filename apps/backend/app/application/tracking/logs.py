from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import asdict, replace
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from functools import partial
from math import ceil
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from app.application.auth.authorization import ProfileAction, authorize
from app.application.health.ai_preferences import AIBackup
from app.application.health.profile import (
    HEALTH_CONSENT_VERSION,
    effective_nutrition,
    require_health,
    tracking_day,
)
from app.application.nutrition.food_tracking_photos import WeightPhotoReading, read_photo
from app.application.prompts.food_tracking import SCALE_PHOTO_V1
from app.application.tracking.today_brief import TodayBrief, today_brief
from app.application.tracking.weekly_summary import WeeklySummary, weekly_message, weekly_streak
from app.application.training.today_workout import TodayWorkoutService
from app.application.training.training_plan import active_plan_locked
from app.domain.auth.accounts import Actor
from app.domain.errors import HealthConflict, InvalidTrackingDate, NotFound, UnsafeGoal
from app.domain.habit_tree import HabitTree, garden_progress, habit_goals, habit_tree
from app.domain.health.profile import HealthProfile, body_profile
from app.domain.nutrition.calories import (
    CalorieReview,
    WeighIn,
    WeightConfirmationRequired,
    WeightTrend,
    adjust_calories,
    weight_trend,
)
from app.domain.nutrition.energy import (
    ActivityDay,
    NutritionDay,
    activity_day,
    activity_kcal,
    nutrition_day,
    summarize_nutrition,
    workout_energy,
)
from app.domain.nutrition.targets import (
    BodyProfile,
    basal_metabolic_rate,
    calc_targets,
    calorie_floor,
)
from app.domain.ports.health import HealthStore
from app.domain.ports.llm import LLMClient, VisionClient
from app.domain.ports.tracking import TrackingStore
from app.domain.tracking import (
    ACTIVE_MINUTES,
    MAX_ACTIVITY_MINUTES,
    ActivityEntry,
    ActivityKind,
    ActivityReport,
    EventKind,
    FreeActivity,
    Intensity,
    JournalDaysResponse,
    JournalDayStatus,
    NutritionTotals,
    Period,
    ProductMetrics,
    ReportWindow,
    WaterDay,
    WaterEntry,
    period_bounds,
    summarize,
)
from app.domain.training.workout import (
    PersonalRecord,
    Workout,
    completed_workout_days,
    personal_records,
)


# nnkienn: dùng chung quyền hồ sơ, đồng ý sức khỏe và chuẩn ngày cho các luồng theo dõi
class TrackingService:
    # nnkienn: nhận nhật ký và hồ sơ dùng chung một giao dịch
    def __init__(
        self, store: TrackingStore, health: HealthStore,
        llm: LLMClient | None = None, ai_backup: AIBackup | None = None,
        exercise_met: dict[str, float] | None = None,
    ) -> None:
        self.store = store
        self.health = health
        self.llm = llm
        self.ai_backup = ai_backup
        self.exercise_met = exercise_met or {}

    # nnkienn: giữ các lần đọc tổng và ghi nhật ký nhất quán với bữa ăn và buổi tập
    @asynccontextmanager
    async def _profile(
        self, actor: Actor, action: ProfileAction, profile_id: UUID,
    ) -> AsyncIterator[tuple[HealthProfile, datetime]]:
        authorize(actor, action, profile_id)
        async with self.health.transaction():
            await self.health.lock_profile(profile_id)
            profile, _ = await require_health(self.health, profile_id)
            yield profile, datetime.now(UTC)

    # nnkienn: dùng ngày hồ sơ và đồng hồ máy chủ, chỉ nhận loại sự kiện
    async def record_event(self, actor: Actor, profile_id: UUID, kind: EventKind) -> None:
        async with self._profile(actor, "record_event", profile_id) as (profile, now):
            day = now.astimezone(ZoneInfo(profile.timezone)).date()
            await self.store.record_event(profile_id, kind, day, now)

    # nnkienn: kiểm quyền quản trị nội dung và xác thực hai bước trước khi tổng hợp
    async def product_metrics(self, actor: Actor) -> ProductMetrics:
        authorize(actor, "admin_content", actor.profile_id)
        async with self.health.transaction():
            return await self.store.product_metrics(datetime.now(UTC))

    # nnkienn: dùng tuổi và số cân hiệu lực vào đúng ngày hoạt động
    async def _activity_body(
        self, profile_id: UUID, profile: HealthProfile, day: date,
    ) -> BodyProfile:
        body = body_profile(profile, day)
        weight = await self.health.latest_weight(profile_id, day)
        return replace(body, weight_kg=weight) if weight is not None else body

    # nnkienn: một nguồn ước tính cho lần ghi, lịch sử và tổng hôm nay
    @staticmethod
    def _activity_entry(activity: FreeActivity, body: BodyProfile) -> ActivityEntry:
        return ActivityEntry(
            **asdict(activity), estimated_kcal=activity_kcal(activity, body),
        )

    # nnkienn: tổng và các lần ghi trong cùng ngày địa phương của chính chủ
    async def today_activity(self, actor: Actor) -> ActivityDay:
        profile_id = actor.profile_id
        async with self._profile(actor, "read", profile_id) as (profile, now):
            day = now.astimezone(ZoneInfo(profile.timezone)).date()
            body = await self._activity_body(profile_id, profile, day)
            logs = await self.store.activities_between(profile_id, day, day)
            workouts = await self.store.workouts_between(profile_id, day, day)
            entries = [self._activity_entry(item, body) for item in logs.get(day, ())]
            return activity_day(day, body, workouts.get(day, ()), self.exercise_met, entries)

    # nnkienn: kiểm giới hạn cả ngày và thêm trong cùng khóa hồ sơ
    async def add_activity(
        self, actor: Actor, day: date | None, kind: ActivityKind, minutes: int,
        intensity: Intensity | None, name: str | None, *, entry_id: UUID | None = None,
    ) -> ActivityEntry:
        profile_id = actor.profile_id
        async with self._profile(actor, "write_workout", profile_id) as (profile, now):
            day = tracking_day(day, now.astimezone(ZoneInfo(profile.timezone)).date())
            logs = await self.store.activities_between(profile_id, day, day)
            if entry_id is not None:
                existing = next((item for item in logs.get(day, ()) if item.id == entry_id), None)
                if existing:
                    body = await self._activity_body(profile_id, profile, day)
                    return self._activity_entry(existing, body)
            if sum(item.minutes for item in logs.get(day, ())) + minutes > MAX_ACTIVITY_MINUTES:
                raise HealthConflict(
                    f"Tổng thời gian vận động tự do tối đa {MAX_ACTIVITY_MINUTES} phút mỗi ngày."
                )
            activity = FreeActivity(entry_id or uuid4(), day, kind, minutes, intensity, name, now)
            await self.store.add_activity(profile_id, activity)
            body = await self._activity_body(profile_id, profile, day)
            return self._activity_entry(activity, body)

    # nnkienn: mặc định hôm nay, hỗ trợ xem từ ngày đã chọn tới hết ngày cuối
    async def activities(
        self, actor: Actor, day: date | None, through: date | None,
    ) -> list[ActivityEntry]:
        profile_id = actor.profile_id
        async with self._profile(actor, "read", profile_id) as (profile, now):
            today = now.astimezone(ZoneInfo(profile.timezone)).date()
            start = tracking_day(day, today)
            end = tracking_day(through, today) if through else start
            if end < start:
                raise InvalidTrackingDate("Ngày kết thúc phải từ ngày bắt đầu trở đi.")
            days = await self.store.activities_between(profile_id, start, end)
            entries = []
            for log_day, activities in days.items():
                body = await self._activity_body(profile_id, profile, log_day)
                entries.extend(self._activity_entry(item, body) for item in activities)
            return entries

    # nnkienn: chỉ cho chính chủ xóa hoạt động của mình
    async def delete_activity(self, actor: Actor, entry_id: UUID) -> None:
        async with self._profile(actor, "write_workout", actor.profile_id):
            await self.store.delete_activity(actor.profile_id, entry_id)

    # nnkienn: tạo hoặc sửa lần ghi theo mã đã cấp cho thao tác đó
    async def save_water(
        self, actor: Actor, entry_id: UUID, day: date, amount_ml: int, *,
        expected: WaterEntry | None = None, create_only: bool = False,
    ) -> tuple[WaterEntry, bool]:
        async with self._profile(actor, "write_water", actor.profile_id) as (profile, now):
            tracking_day(day, now.astimezone(ZoneInfo(profile.timezone)).date())
            if expected is not None or create_only:
                try:
                    current = await self.store.water(actor.profile_id, entry_id)
                except NotFound:
                    if expected is not None:
                        raise HealthConflict("Lần uống nước đã thay đổi.") from None
                else:
                    if create_only:
                        return current, False
                    if current != expected:
                        raise HealthConflict("Lần uống nước đã thay đổi.")
            return await self.store.save_water(actor.profile_id, entry_id, day, amount_ml, now)

    # nnkienn: ghi nước và trả luôn tổng ngày cùng cờ vừa chạm mốc mục tiêu trong một lượt
    async def save_water_with_summary(
        self, actor: Actor, entry_id: UUID, day: date, amount_ml: int,
    ) -> tuple[WaterEntry, bool, WaterDay, bool]:
        async with self._profile(actor, "write_water", actor.profile_id) as (profile, now):
            tracking_day(day, now.astimezone(ZoneInfo(profile.timezone)).date())
            before = await self.store.water_day(actor.profile_id, day, 1, 0)
            entry, created = await self.store.save_water(
                actor.profile_id, entry_id, day, amount_ml, now,
            )
            after = await self.store.water_day(actor.profile_id, day, 20, 0)
            just_reached = not before.goal_reached and after.goal_reached
            return entry, created, after, just_reached

    # nnkienn: đọc chi tiết lần ghi theo phiên chính chủ
    async def water(self, actor: Actor, entry_id: UUID) -> WaterEntry:
        async with self._profile(actor, "read", actor.profile_id):
            return await self.store.water(actor.profile_id, entry_id)

    # nnkienn: nếu chưa chọn ngày thì dùng hôm nay của hồ sơ
    async def water_day(
        self, actor: Actor, day: date | None, limit: int, offset: int,
    ) -> WaterDay:
        async with self._profile(actor, "read", actor.profile_id) as (profile, now):
            day = tracking_day(day, now.astimezone(ZoneInfo(profile.timezone)).date())
            return await self.store.water_day(actor.profile_id, day, limit, offset)

    # nnkienn: xóa lần ghi theo phiên chính chủ và cập nhật tổng ngay ở lần đọc sau
    async def delete_water(
        self, actor: Actor, entry_id: UUID, *, expected: WaterEntry | None = None,
    ) -> None:
        async with self._profile(actor, "write_water", actor.profile_id):
            if expected is not None:
                if await self.store.water(actor.profile_id, entry_id) != expected:
                    raise HealthConflict("Lần uống nước đã thay đổi.")
            await self.store.delete_water(actor.profile_id, entry_id)

    # nnkienn: lưu số cân thật làm nguồn cho biểu đồ lịch sử
    async def save_weight(
        self, actor: Actor, reading: WeighIn, confirmed_previous: WeighIn | None,
    ) -> bool:
        async with self._profile(actor, "write_weight", actor.profile_id) as (profile, now):
            tracking_day(reading.day, now.astimezone(ZoneInfo(profile.timezone)).date())
            previous = await self._previous_weight(actor.profile_id, reading)
            if previous is not None and confirmed_previous != previous:
                raise WeightConfirmationRequired(previous)
            return await self.store.save_weight(actor.profile_id, reading)

    # nnkienn: tra cùng mốc xác nhận cho xem trước và lần ghi cân thực tế
    async def _previous_weight(self, profile_id: UUID, reading: WeighIn) -> WeighIn | None:
        previous = await self.store.weights(profile_id, reading.day, 1, 0)
        if previous:
            change = Decimal(str(reading.weight_kg)) - Decimal(str(previous[0].weight_kg))
            if abs(change) > 3:
                return previous[0]
        return None

    # nnkienn: so phiên bản dưới khóa hồ sơ khi xác nhận ghi đè hoặc hoàn tác số cân
    async def coach_weight(
        self, actor: Actor, reading: WeighIn | None = None, *, weight_kg: float | None = None,
        expected_revision: str | None = None, restore: WeighIn | None = None, undo: bool = False,
    ) -> tuple[WeighIn, WeighIn | None, str | None]:
        profile_id = actor.profile_id
        async with self._profile(actor, "write_weight", profile_id) as (profile, now):
            today = now.astimezone(ZoneInfo(profile.timezone)).date()
            if reading is None:
                if weight_kg is None:
                    raise ValueError("Cần có số cân mới.")
                target = WeighIn(today, weight_kg)
            else:
                target = reading
            tracking_day(target.day, today)
            revision = await self.store.weight_revision(profile_id, target.day)
            if reading is None:
                rows = await self.store.weights(profile_id, target.day, 1, 0)
                latest = rows[0] if rows else None
                if latest and (revision or abs(
                    Decimal(str(latest.weight_kg)) - Decimal(str(target.weight_kg))
                ) > 3):
                    return target, latest, revision
            elif revision != expected_revision:
                raise HealthConflict("Số cân đã thay đổi. Bạn mở Nhật ký xem lại nhé.")
            if undo and restore is None:
                await self.store.delete_weight(profile_id, target.day)
                return target, None, None
            await self.store.save_weight(profile_id, restore or target)
            return target, None, await self.store.weight_revision(profile_id, target.day)

    # nnkienn: trả số cân lịch sử theo thứ tự gần nhất trước
    async def weight_history(
        self, actor: Actor, through: date | None, limit: int, offset: int,
    ) -> tuple[WeighIn, ...]:
        async with self._profile(actor, "read", actor.profile_id) as (profile, now):
            through = tracking_day(through, now.astimezone(ZoneInfo(profile.timezone)).date())
            return await self.store.weights(actor.profile_id, through, limit, offset)

    # nnkienn: xu hướng cân tới ngày đã chọn, đọc đủ 14 lần cân gần nhất cho hai cửa sổ tuần
    async def weight_trend(self, actor: Actor, through: date | None) -> WeightTrend:
        async with self._profile(actor, "read", actor.profile_id) as (profile, now):
            through = tracking_day(through, now.astimezone(ZoneInfo(profile.timezone)).date())
            return weight_trend(await self.store.weights(actor.profile_id, through, 14, 0), through)

    # nnkienn: kiểm quyền trước khi tiếp nhận ảnh cân cá nhân
    async def weight_photo_access(self, actor: Actor) -> None:
        authorize(actor, "write_weight", actor.profile_id)
        async with self.health.transaction():
            await require_health(self.health, actor.profile_id)

    # nnkienn: đọc số cân từ ảnh đã xử lý để người dùng xem trước khi lưu
    async def recognize_photo(self, vision: VisionClient, image: bytes) -> WeightPhotoReading:
        return await read_photo(vision, image, SCALE_PHOTO_V1, WeightPhotoReading)

    # nnkienn: gỡ số cân nhập nhầm khỏi báo cáo của chính chủ
    async def delete_weight(self, actor: Actor, day: date) -> None:
        async with self._profile(actor, "write_weight", actor.profile_id):
            await self.store.delete_weight(actor.profile_id, day)

    # nnkienn: hướng dẫn vẫn xem được khi chưa có đồng ý xử lý nhật ký cá nhân
    async def personal_record(self, actor: Actor, exercise_id: str) -> PersonalRecord | None:
        profile_id = actor.profile_id
        authorize(actor, "read_report", profile_id)
        async with self.health.transaction():
            if await self.health.consent_version(profile_id) != HEALTH_CONSENT_VERSION:
                return None
            workouts = await self.store.workouts_between(
                profile_id, date.min, date.max, exercise_id,
            )
            return personal_records(workouts).get(exercise_id)

    # nnkienn: trả danh sách ngày có nhật ký bữa ăn hoặc nước cho dải ngày trên Nhật ký
    async def journal_days(
        self, actor: Actor, profile_id: UUID, start_day: date, end_day: date,
    ) -> JournalDaysResponse:
        async with self._profile(actor, "read_report", profile_id) as (profile, now):
            today = now.astimezone(ZoneInfo(profile.timezone)).date()
            if end_day < start_day or (end_day - start_day).days > 31:
                raise InvalidTrackingDate("Khoảng ngày không hợp lệ (tối đa 31 ngày).")
            bounded_end = min(end_day, today)
            points = (
                await self.store.report_days(
                    profile_id, start_day, bounded_end,
                    include_nutrition=(profile_id == actor.profile_id), workouts={},
                )
                if start_day <= bounded_end else ()
            )
            by_day = {point.day: point for point in points}
            days = []
            cursor = start_day
            while cursor <= end_day:
                point = by_day.get(cursor)
                nutrition = point.nutrition if point else None
                has_meals = bool(nutrition and nutrition.confirmed_meals > 0)
                has_water = bool(nutrition and nutrition.water_entries > 0)
                days.append(JournalDayStatus(
                    cursor, has_meals or has_water, has_meals, has_water,
                ))
                cursor += timedelta(days=1)
            return JournalDaysResponse(today, tuple(days))

    # nnkienn: tổng hợp cùng số ngày đã qua của kỳ trước khi kỳ hiện tại còn dở
    async def report(
        self, actor: Actor, profile_id: UUID, period: Period, anchor: date | None,
        *, include_activities: bool = False,
    ) -> ActivityReport:
        async with self._profile(actor, "read_report", profile_id) as (profile, now):
            report, _ = await self._report_locked(
                profile_id, period, anchor, profile.timezone, now,
                include_nutrition=profile_id == actor.profile_id,
                include_activities=include_activities,
                profile=profile,
            )
            return report

    # nnkienn: đọc cùng dữ liệu báo cáo khi gọi từ tổng kết tuần
    async def _report_locked(
        self, profile_id: UUID, period: Period, anchor: date | None, timezone: str,
        now: datetime, *, include_nutrition: bool, include_activities: bool = False,
        profile: HealthProfile | None = None,
    ) -> tuple[ActivityReport, dict[date, list[Workout]]]:
        today = now.astimezone(ZoneInfo(timezone)).date()
        start, end = period_bounds(tracking_day(anchor, today), period)
        if start == date.min:
            raise InvalidTrackingDate("Ngày đã chọn quá sớm để so sánh với kỳ trước.")
        through = min(end, today)
        previous_start, previous_end = period_bounds(start - timedelta(days=1), period)
        previous_through = previous_end
        if through < end:
            previous_through = min(previous_end, previous_start + (through - start))
        history = await self.store.workouts_between(
            profile_id, date.min if period == "week" else previous_start, through,
        )
        points = await self.store.report_days(
            profile_id, previous_start, through, include_nutrition, history,
        )
        current = tuple(point for point in points if point.day >= start)
        if include_activities and profile is not None:
            raw_activities = await self.store.activities_between(profile_id, start, through)
            enriched = []
            for point in current:
                items = raw_activities.get(point.day, ())
                if items:
                    body = await self._activity_body(profile_id, profile, point.day)
                    entries = tuple(self._activity_entry(item, body) for item in items)
                    enriched.append(replace(point, activities=entries))
                else:
                    enriched.append(point)
            current = tuple(enriched)
        previous = tuple(point for point in points if point.day <= previous_through)
        records = personal_records(history) if period == "week" else {}
        if records:
            names_en = {entry.exercise.id: entry.exercise.name_en
                        for entry in await self.health.catalog()}
            records = {
                key: replace(rec, name_en=rec.name_en or names_en.get(rec.exercise_id))
                for key, rec in records.items()
            }
        # nnkienn: dùng đủ tuần trước cho thẻ thứ Hai, giữ nguyên kỳ đối chiếu từng ngày
        recap = period == "week" and include_nutrition and today == start and any(
            point.day < start and (
                point.completed_sets or point.completed_workouts or point.activity_minutes
                or point.weight_kg is not None
                or (point.nutrition and (
                    point.nutrition.water_entries or point.nutrition.confirmed_meals
                ))
            ) for point in points
        )
        current_totals = summarize(current)
        planned_workouts = profile.sessions_per_week if profile else 0
        if period == "week":
            _, _, _, active_plan = await active_plan_locked(self.health, profile_id)
            if active_plan and active_plan.week_start == start:
                planned_workouts = len(active_plan.sessions)
        has_activity = bool(
            current_totals.completed_workouts or current_totals.completed_sets
            or current_totals.activity_minutes
        )
        has_pain = bool(current_totals.days_with_pain or (current_totals.pain_reports or 0))
        has_meals = bool(current_totals.nutrition and current_totals.nutrition.confirmed_meals)
        has_water = bool(current_totals.nutrition and current_totals.nutrition.water_entries)
        is_empty = not (
            has_activity or has_meals or has_water or current_totals.weigh_ins or has_pain
        )
        can_go_next = end < today
        day_status = None
        if period == "day" and include_nutrition and current:
            point = current[0]
            if point.nutrition is None or point.nutrition.confirmed_meals == 0:
                day_status = "unlogged"
            else:
                saved = await self.health.health_profile(profile_id)
                if saved is not None:
                    targets, body = await effective_nutrition(
                        self.health, profile_id, saved[0], saved[1], point.day,
                    )
                    acts = await self.store.activities_between(profile_id, point.day, point.day)
                    expended, _ = workout_energy(
                        body, history.get(point.day, ()), self.exercise_met,
                        acts.get(point.day, ()),
                    )
                    day_status = nutrition_day(
                        point.day, targets.calories if targets else None,
                        point.nutrition.consumed_calories, expended, today=today,
                    ).status
        return ActivityReport(
            profile_id, timezone, period,
            ReportWindow(start, end, through, current_totals),
            ReportWindow(previous_start, previous_end, previous_through, summarize(previous)),
            current, tuple(record for record in records.values() if record.day >= start),
            goal_minutes=ACTIVE_MINUTES, today=today,
            weekly_recap_day=previous_end if recap else None,
            planned_workouts=planned_workouts,
            active_days_goal=7,
            is_empty=is_empty,
            has_activity=has_activity,
            has_pain=has_pain,
            next_day=(end + timedelta(days=1)) if can_go_next else None,
            can_go_next=can_go_next,
            day_nutrition_status=day_status,
        ), history

    # nnkienn: không đưa mục tiêu riêng của người tập vào báo cáo của người quản lý
    async def calorie_status(
        self, actor: Actor, through: date | None = None,
    ) -> CalorieReview | None:
        profile_id = actor.profile_id
        authorize(actor, "read_report", profile_id)
        async with self.health.transaction():
            profile, revision = await require_health(self.health, profile_id)
            today = datetime.now(ZoneInfo(profile.timezone)).date()
            return await self.health.calorie_review(
                profile_id, revision, tracking_day(through, today),
            )

    # nnkienn: đọc hồ sơ, lộ trình tuần và nhật ký tập trong cùng giao dịch cho màn Hôm nay
    async def today_brief(self, actor: Actor) -> TodayBrief:
        profile_id = actor.profile_id
        authorize(actor, "read_report", profile_id)
        async with self.health.transaction():
            health, _ = await require_health(self.health, profile_id)
            _, _, today, plan = await active_plan_locked(self.health, profile_id)
            history = await self.store.workouts_between(profile_id, date.min, today)
        now = datetime.now(ZoneInfo(health.timezone))
        return today_brief(
            health, plan, now, completed_workout_days(history),
            stopped=any(workout.stopped for workout in history.get(today, ())),
        )

    # nnkienn: dùng cùng tóm tắt và quyền truy cập cho chat, hồ sơ và gia đình
    async def weekly_summary(
        self, actor: Actor, profile_id: UUID, day: date | None, *, use_model: bool = True,
    ) -> WeeklySummary:
        authorize(actor, "read_report", profile_id)
        own_profile = actor.profile_id == profile_id
        async with self.health.transaction():
            await self.health.lock_profile(profile_id)
            profile, revision = await require_health(self.health, profile_id)
            now = datetime.now(UTC)
            report, workouts = await self._report_locked(
                profile_id, "week", day, profile.timezone, now, include_nutrition=own_profile,
                profile=profile,
            )
            through = report.current.through_day
            days = completed_workout_days(workouts)
            readings = await self.store.weights(profile_id, through, 14, 0)
            trend = weight_trend(readings, through).trend_kg
            review = None
            nutrition = None
            garden = None
            watered_days = None
            if own_profile:
                total, _, watered_days = await self.store.waterings(
                    profile_id, through, report.current.start_day,
                )
                garden = garden_progress(total)
                review = await self.health.calorie_review(profile_id, revision, through)
                activities = await self.store.activities_between(
                    profile_id, report.current.start_day, through,
                )
                points = []
                for point in report.days:
                    if point.nutrition is None or point.nutrition.confirmed_meals == 0:
                        points.append(NutritionDay(point.day, "unlogged"))
                        continue
                    targets, body = await effective_nutrition(
                        self.health, profile_id, profile, revision, point.day,
                    )
                    expended, _ = workout_energy(
                        body, workouts.get(point.day, ()), self.exercise_met,
                        activities.get(point.day, ()),
                    )
                    points.append(nutrition_day(
                        point.day, targets.calories if targets else None,
                        point.nutrition.consumed_calories, expended,
                        today=now.astimezone(ZoneInfo(profile.timezone)).date(),
                    ))
                nutrition = summarize_nutrition(tuple(points))
        streak = weekly_streak(
            days, report.current.start_day, now.astimezone(ZoneInfo(report.timezone)).date()
            <= report.current.end_day,
        )
        backup = partial(self.ai_backup.backup_for, actor, profile_id) if self.ai_backup else None
        message = await weekly_message(
            report.current.totals, self.llm if use_model else None, backup if use_model else None,
        )
        return WeeklySummary(
            report, review, message, streak, nutrition, trend,
            garden=garden, watered_days=watered_days,
        )

    # nnkienn: cây thói quen — ba việc hôm nay và độ lớn cây đọc trong cùng giao dịch hồ sơ
    async def _habit_tree(self, profile_id: UUID) -> HabitTree:
        view, *_ = await TodayWorkoutService(self.health).workout_locked(profile_id)
        point, = await self.store.report_days(
            profile_id, view.day, view.day, include_nutrition=True,
            workouts=await self.store.workouts_between(profile_id, view.day, view.day),
        )
        nutrition = point.nutrition or NutritionTotals()
        count, last, _ = await self.store.waterings(profile_id, view.day, view.day)
        goals = habit_goals(
            nutrition.water_ml, nutrition.confirmed_meals, point.active, view.status, view.stopped,
        )
        return habit_tree(view.day, count, last, goals)

    # nnkienn: cây thói quen — chỉ chính chủ xem cây của mình
    async def habit_tree(self, actor: Actor) -> HabitTree:
        async with self._profile(actor, "read", actor.profile_id):
            return await self._habit_tree(actor.profile_id)

    # nnkienn: cây thói quen — tưới khi đủ ba việc; tưới lại trong ngày trả cây hiện tại
    async def water_tree(self, actor: Actor) -> HabitTree:
        async with self._profile(actor, "water_tree", actor.profile_id) as (_, now):
            before = await self._habit_tree(actor.profile_id)
            if before.watered_today:
                return before
            if not before.can_water:
                raise HealthConflict("Hãy xong đủ ba việc hôm nay rồi tưới cây nhé.")
            await self.store.save_watering(actor.profile_id, before.day, now)
            after = await self._habit_tree(actor.profile_id)
            return replace(after, stage_grew=after.story_key != before.story_key)

    # nnkienn: xét một lần cho tuần vừa kết thúc, giữ khóa cùng luồng sửa số cân
    async def review_calories(self, profile_id: UUID, now: datetime) -> bool:
        async with self.health.transaction():
            await self.health.lock_profile(profile_id)
            if await self.health.consent_version(profile_id) != HEALTH_CONSENT_VERSION:
                return False
            record = await self.health.health_profile(profile_id)
            if record is None:
                return False
            profile, revision = record
            screening = await self.health.latest_screening(profile_id)
            if screening is not None and screening.result == "stop":
                return False
            today = now.astimezone(ZoneInfo(profile.timezone)).date()
            day = today - timedelta(days=today.weekday() + 1)
            previous_review = await self.health.calorie_review(profile_id, revision, day)
            if (previous_review is not None and previous_review.day == day
                    and previous_review.decision.action != "insufficient_data"):
                return False
            readings = await self.store.weights(profile_id, day, 14, 0)
            if not readings or readings[0].day < day - timedelta(days=6):
                return False
            body = replace(body_profile(profile, day), weight_kg=readings[0].weight_kg)
            try:
                base = calc_targets(body)
            except UnsafeGoal:
                return False
            floor = ceil(calorie_floor(body, basal_metabolic_rate(body)))
            changed = await self.health.calorie_review(
                profile_id, revision, day, changed_only=True,
            )
            current = max(floor, changed.decision.new_calories) if changed else base.calories
            decision = adjust_calories(
                readings, day, current, profile.goal, floor, changed.day if changed else None,
            )
            if previous_review == CalorieReview(day, decision):
                return False
            await self.health.save_calorie_review(
                profile_id, revision, CalorieReview(day, decision),
            )
            return True
