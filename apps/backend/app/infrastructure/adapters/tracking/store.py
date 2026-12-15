from collections import defaultdict
from dataclasses import asdict, replace
from datetime import date, datetime, timedelta
from uuid import UUID, uuid4

from sqlalchemy import delete, func, literal_column, select, text, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.errors import NotFound
from app.domain.numbers import round_half_up
from app.domain.nutrition.calories import WeighIn
from app.domain.tracking import (
    EventKind,
    FreeActivity,
    NutritionTotals,
    ProductMetrics,
    ReportDay,
    RetentionCohort,
    WaterDay,
    WaterEntry,
    WeeklyRegistrations,
)
from app.domain.training.workout import Workout
from app.infrastructure.adapters.health.models import plans, workout_logs
from app.infrastructure.adapters.health.store import workout_schema
from app.infrastructure.adapters.meals.models import meal_logs
from app.infrastructure.adapters.meals.store import confirmed_meal_totals, macro_schema
from app.infrastructure.adapters.tracking.models import (
    activity_logs,
    habit_waterings,
    product_events,
    water_logs,
    weigh_ins,
)

water_columns = (water_logs.c.id, water_logs.c.day, water_logs.c.amount_ml, water_logs.c.created_at)


# nnkienn: lưu nhật ký riêng theo hồ sơ và đọc báo cáo từ các bảng nghiệp vụ thật
class SQLTrackingStore:
    # nnkienn: dùng kết nối của giao dịch hồ sơ
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    # nnkienn: chỉ đưa hồ sơ có lần cân gần đây vào lượt xét calo
    async def profiles_with_weights_since(self, day: date) -> list[UUID]:
        profiles = await self.db.scalars(select(weigh_ins.c.profile_id)
                                         .where(weigh_ins.c.day >= day).distinct())
        return list(profiles)

    # nnkienn: thêm hoạt động trong giao dịch đã khóa hồ sơ
    async def add_activity(self, profile_id: UUID, activity: FreeActivity) -> None:
        await self.db.execute(
            activity_logs.insert().values(profile_id=profile_id, **asdict(activity))
        )

    # nnkienn: đọc từng ngày theo thứ tự ghi mới nhất trước
    async def activities_between(
        self, profile_id: UUID, start: date, end: date,
    ) -> dict[date, list[FreeActivity]]:
        c = activity_logs.c
        rows = await self.db.execute(
            select(c.id, c.day, c.kind, c.minutes, c.intensity, c.name, c.created_at)
            .where(c.profile_id == profile_id, c.day.between(start, end))
            .order_by(c.day.desc(), c.created_at.desc(), c.id.desc())
        )
        days: dict[date, list[FreeActivity]] = defaultdict(list)
        for row in rows:
            days[row.day].append(FreeActivity(*row))
        return days

    # nnkienn: lọc theo cả hồ sơ và mã bản ghi
    async def delete_activity(self, profile_id: UUID, entry_id: UUID) -> None:
        c = activity_logs.c
        deleted = await self.db.scalar(delete(activity_logs).where(
            c.profile_id == profile_id, c.id == entry_id,
        ).returning(c.id))
        if deleted is None:
            raise NotFound("Không tìm thấy hoạt động.")

    # nnkienn: giữ thời điểm ghi lần đầu khi cập nhật hoặc gửi lại cùng mã
    async def save_water(
        self, profile_id: UUID, entry_id: UUID, day: date, amount_ml: int, now: datetime,
    ) -> tuple[WaterEntry, bool]:
        created = await self.db.scalar(
            pg_insert(water_logs)
            .values(
                profile_id=profile_id, id=entry_id, day=day, amount_ml=amount_ml, created_at=now,
            )
            .on_conflict_do_nothing(index_elements=[water_logs.c.profile_id, water_logs.c.id])
            .returning(water_logs.c.id)
        )
        if created is not None:
            return WaterEntry(entry_id, day, amount_ml, now), True
        row = (await self.db.execute(
            update(water_logs)
            .where(water_logs.c.profile_id == profile_id, water_logs.c.id == entry_id)
            .values(day=day, amount_ml=amount_ml).returning(*water_columns)
        )).one()
        return WaterEntry(*row), False

    # nnkienn: chỉ đọc bản ghi nước của đúng hồ sơ trong phiên
    async def water(self, profile_id: UUID, entry_id: UUID) -> WaterEntry:
        row = (await self.db.execute(select(*water_columns).where(
            water_logs.c.profile_id == profile_id, water_logs.c.id == entry_id,
        ))).one_or_none()
        if row is None:
            raise NotFound("Không tìm thấy lần ghi nước uống.")
        return WaterEntry(*row)

    # nnkienn: cộng lượng nước cả ngày trước khi phân trang
    async def water_day(self, profile_id: UUID, day: date, limit: int, offset: int) -> WaterDay:
        conditions = (water_logs.c.profile_id == profile_id, water_logs.c.day == day)
        total_ml, total = (await self.db.execute(
            select(func.coalesce(func.sum(water_logs.c.amount_ml), 0), func.count())
            .select_from(water_logs).where(*conditions)
        )).one()
        rows = await self.db.execute(
            select(*water_columns).where(*conditions)
            .order_by(water_logs.c.created_at.desc(), water_logs.c.id.desc())
            .limit(limit).offset(offset)
        )
        return WaterDay.from_logs(day, total_ml, total, tuple(WaterEntry(*row) for row in rows))

    # nnkienn: xóa đúng bản ghi nước của hồ sơ, có thể gửi lại yêu cầu
    async def delete_water(self, profile_id: UUID, entry_id: UUID) -> None:
        await self.db.execute(delete(water_logs).where(
            water_logs.c.profile_id == profile_id, water_logs.c.id == entry_id,
        ))

    # nnkienn: giữ đúng một số cân cho mỗi hồ sơ và mỗi ngày địa phương
    async def save_weight(self, profile_id: UUID, reading: WeighIn) -> bool:
        created = await self.db.scalar(
            pg_insert(weigh_ins)
            .values(profile_id=profile_id, day=reading.day, weight_kg=reading.weight_kg)
            .on_conflict_do_nothing(index_elements=[weigh_ins.c.profile_id, weigh_ins.c.day])
            .returning(weigh_ins.c.day)
        )
        if created is not None:
            return True
        await self.db.execute(update(weigh_ins).where(
            weigh_ins.c.profile_id == profile_id, weigh_ins.c.day == reading.day,
        ).values(weight_kg=reading.weight_kg))
        return False

    # nnkienn: đọc số cân gần nhất hoặc lịch sử phân trang của cùng hồ sơ
    async def weights(
        self, profile_id: UUID, through: date, limit: int, offset: int,
    ) -> tuple[WeighIn, ...]:
        rows = await self.db.execute(
            select(weigh_ins.c.day, weigh_ins.c.weight_kg)
            .where(weigh_ins.c.profile_id == profile_id, weigh_ins.c.day <= through)
            .order_by(weigh_ins.c.day.desc()).limit(limit).offset(offset)
        )
        return tuple(WeighIn(day, float(kg)) for day, kg in rows)

    # nnkienn: dùng phiên bản dòng Postgres, kể cả lần ghi lại cùng số cân
    async def weight_revision(self, profile_id: UUID, day: date) -> str | None:
        query = select(literal_column("xmin::text")).select_from(weigh_ins).where(
            weigh_ins.c.profile_id == profile_id, weigh_ins.c.day == day,
        )
        return await self.db.scalar(query)

    # nnkienn: bỏ số cân nhập nhầm trong ngày đã chọn
    async def delete_weight(self, profile_id: UUID, day: date) -> None:
        await self.db.execute(delete(weigh_ins).where(
            weigh_ins.c.profile_id == profile_id, weigh_ins.c.day == day,
        ))

    # nnkienn: cây thói quen — đọc cả mốc truyện và số ngày tưới trong kỳ ở cùng thời điểm
    async def waterings(
        self, profile_id: UUID, through: date, since: date,
    ) -> tuple[int, date | None, int]:
        day = habit_waterings.c.day
        count, last, in_period = (await self.db.execute(
            select(func.count(), func.max(day), func.count().filter(day >= since)).where(
                habit_waterings.c.profile_id == profile_id, day <= through,
            )
        )).one()
        return count, last, in_period

    # nnkienn: cây thói quen — bấm tưới lại trong ngày không cộng thêm
    async def save_watering(self, profile_id: UUID, day: date, now: datetime) -> None:
        await self.db.execute(
            pg_insert(habit_waterings).values(profile_id=profile_id, day=day, created_at=now)
            .on_conflict_do_nothing(index_elements=[
                habit_waterings.c.profile_id, habit_waterings.c.day,
            ])
        )

    # nnkienn: chỉ cộng bữa đã xác nhận cùng các lần ghi nước trong khoảng báo cáo
    async def _nutrition_by_day(
        self, profile_id: UUID, start: date, end: date,
    ) -> dict[date, NutritionTotals]:
        water = await self.db.execute(
            select(water_logs.c.day, func.sum(water_logs.c.amount_ml), func.count())
            .where(water_logs.c.profile_id == profile_id, water_logs.c.day.between(start, end))
            .group_by(water_logs.c.day)
        )
        meals = (await self.db.execute(
            confirmed_meal_totals(profile_id).add_columns(meal_logs.c.day)
            .where(meal_logs.c.day.between(start, end))
            .group_by(meal_logs.c.day)
        )).mappings()
        nutrition = {
            day: NutritionTotals(water_ml=total, water_entries=count) for day, total, count in water
        }
        for row in meals:
            day = row["day"]
            nutrition[day] = replace(
                nutrition.get(day, NutritionTotals()),
                consumed_calories=row["consumed_calories"],
                confirmed_meals=row["confirmed_meals"],
                consumed_macros=macro_schema.validate_python(dict(row)),
            )
        return nutrition

    # nnkienn: một truy vấn nhật ký tập cho tổng ngày và báo cáo
    async def workouts_between(
        self, profile_id: UUID, start: date, end: date,
        exercise_id: str | None = None,
    ) -> dict[date, list[Workout]]:
        logs = workout_logs.c
        query = select(logs.day, logs.details).join(plans, logs.plan_id == plans.c.id).where(
            plans.c.profile_id == profile_id, logs.day.between(start, end),
        )
        if exercise_id is not None:
            match = [{"exercise_id": exercise_id}]
            query = query.where(
                logs.details.contains({"items": match})
                | logs.details.contains({"past_exercises": match})
            )
        rows = await self.db.execute(query.order_by(logs.day, logs.updated_at, logs.plan_id))
        workouts: dict[date, list[Workout]] = defaultdict(list)
        for day, details in rows:
            workouts[day].append(workout_schema.validate_python(details))
        return workouts

    # nnkienn: điền ngày trống và đọc buổi tập, số cân theo hồ sơ và khoảng ngày
    async def report_days(
        self, profile_id: UUID, start: date, end: date, include_nutrition: bool,
        workouts: dict[date, list[Workout]],
    ) -> tuple[ReportDay, ...]:
        nutrition = (
            await self._nutrition_by_day(profile_id, start, end) if include_nutrition else {}
        )
        c = activity_logs.c
        minutes = dict((await self.db.execute(
            select(c.day, func.sum(c.minutes))
            .where(c.profile_id == profile_id, c.day.between(start, end)).group_by(c.day)
        )).all())
        weights = {
            day: float(kg) for day, kg in await self.db.execute(
                select(weigh_ins.c.day, weigh_ins.c.weight_kg)
                .where(weigh_ins.c.profile_id == profile_id, weigh_ins.c.day.between(start, end))
            )
        }
        empty_nutrition = NutritionTotals() if include_nutrition else None
        points = []
        for offset in range((end - start).days + 1):
            day = start + timedelta(days=offset)
            sessions = workouts.get(day, [])
            pain_counts = [session.pain_report_count() for session in sessions]
            points.append(ReportDay(
                day, nutrition.get(day, empty_nutrition), minutes.get(day, 0),
                sum(session.phase() == "complete" for session in sessions),
                sum(session.completed_sets() for session in sessions),
                any(session.pain_exercise_ids or session.painful_joints
                    or session.stopped in ("pain", "urgent") for session in sessions),
                weights.get(day),
                None if None in pain_counts else sum(count or 0 for count in pain_counts),
                partial_workouts=sum(session.is_partial() for session in sessions),
            ))
        return tuple(points)

    # nnkienn: sự kiện không có nội dung thẻ hoặc thông tin thiết bị
    async def record_event(
        self, profile_id: UUID, kind: EventKind, day: date, now: datetime,
    ) -> None:
        await self.db.execute(product_events.insert().values(
            id=uuid4(), profile_id=profile_id, kind=kind, day=day, created_at=now,
        ))

    # nnkienn: nhóm theo ngày đăng ký, tính từng hồ sơ đúng một lần trong bảy ngày
    async def product_metrics(self, now: datetime) -> ProductMetrics:
        # Đăng ký mật khẩu và đăng nhập liên kết đều ghi registered vào nhật ký tài khoản.
        registrations = await self.db.execute(text("""
            WITH registered AS (
                SELECT user_id, min(created_at) AS created_at
                FROM auth_events WHERE kind = 'registered' GROUP BY user_id
            ), cohort AS (
                SELECT p.id, timezone(zone, r.created_at)::date AS day,
                       timezone(zone, :now)::date AS today
                FROM registered r JOIN profiles p ON p.user_id = r.user_id
                LEFT JOIN health_profiles h ON p.id = h.profile_id
                CROSS JOIN LATERAL (
                    SELECT coalesce(h.details->>'timezone', 'Asia/Ho_Chi_Minh') AS zone
                ) z
            )
            SELECT c.day, count(*) AS registrations,
                CASE WHEN min(c.today) >= c.day + 1
                     THEN round(100.0 * count(d1.day) / count(*), 2) END AS d1_pct,
                CASE WHEN min(c.today) >= c.day + 7
                     THEN round(100.0 * count(d7.day) / count(*), 2) END AS d7_pct,
                CASE WHEN min(c.today) >= c.day + 30
                     THEN round(100.0 * count(d30.day) / count(*), 2) END AS d30_pct
            FROM cohort c
            LEFT JOIN active_days d1 ON d1.profile_id = c.id AND d1.day = c.day + 1
            LEFT JOIN active_days d7 ON d7.profile_id = c.id AND d7.day = c.day + 7
            LEFT JOIN active_days d30 ON d30.profile_id = c.id AND d30.day = c.day + 30
            GROUP BY c.day ORDER BY c.day DESC
        """), {"now": now})
        cohorts = [RetentionCohort(**row) for row in registrations.mappings()]
        weekly: dict[date, int] = defaultdict(int)
        for cohort in cohorts:
            weekly[cohort.day - timedelta(days=cohort.day.weekday())] += cohort.registrations

        active = await self.db.execute(text("""
            WITH local_days AS (
                SELECT profile_id,
                       timezone(coalesce(details->>'timezone', 'Asia/Ho_Chi_Minh'), :now)::date
                           AS today
                FROM health_profiles
            ), active AS (
                SELECT profile_id, today, bool_or(day = today) AS daily
                FROM active_days JOIN local_days USING (profile_id)
                WHERE day BETWEEN today - 6 AND today GROUP BY profile_id, today
            )
            SELECT daily,
                EXISTS (SELECT FROM product_events e WHERE e.profile_id = a.profile_id
                        AND e.kind = 'card_shared' AND e.day BETWEEN today - 6 AND today) AS shared,
                EXISTS (SELECT FROM meal_logs m WHERE m.profile_id = a.profile_id
                        AND m.confirmed_at IS NOT NULL
                        AND m.day BETWEEN today - 6 AND today) AS ate,
                EXISTS (SELECT FROM activity_logs l WHERE l.profile_id = a.profile_id
                        AND l.day BETWEEN today - 6 AND today) AS moved,
                ARRAY(SELECT w.details FROM workout_logs w JOIN plans p ON w.plan_id = p.id
                      WHERE p.profile_id = a.profile_id AND w.day BETWEEN today - 6 AND today
                ) AS workouts
            FROM active a
        """), {"now": now})
        dau = wau = both = shared = 0
        for row in active:
            wau += 1
            dau += row.daily
            shared += row.shared
            if row.ate and (row.moved or any(
                workout_schema.validate_python(log).phase() == "complete" for log in row.workouts
            )):
                both += 1
        return ProductMetrics(
            dau, wau, round_half_up(100 * both / wau, 2) if wau else None,
            round_half_up(100 * shared / wau, 2) if wau else None,
            [WeeklyRegistrations(day, count) for day, count in weekly.items()], cohorts,
        )
