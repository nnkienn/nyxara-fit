from collections import defaultdict
from dataclasses import asdict, replace
from datetime import date, datetime, timedelta
from uuid import UUID

from sqlalchemy import delete, func, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.errors import NotFound
from app.domain.nutrition.calories import WeighIn
from app.domain.tracking import FreeActivity, NutritionTotals, ReportDay, WaterDay, WaterEntry
from app.domain.training.workout import Workout
from app.infrastructure.adapters.health.models import plans, workout_logs
from app.infrastructure.adapters.health.store import workout_schema
from app.infrastructure.adapters.meals.models import meal_logs
from app.infrastructure.adapters.meals.store import confirmed_meal_totals, macro_schema
from app.infrastructure.adapters.tracking.models import (
    activity_logs,
    habit_waterings,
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

    # nnkienn: bỏ số cân nhập nhầm trong ngày đã chọn
    async def delete_weight(self, profile_id: UUID, day: date) -> None:
        await self.db.execute(delete(weigh_ins).where(
            weigh_ins.c.profile_id == profile_id, weigh_ins.c.day == day,
        ))

    # nnkienn: cây thói quen — đếm ngày tưới và lấy ngày gần nhất trong một truy vấn
    async def waterings(self, profile_id: UUID, through: date) -> tuple[int, date | None]:
        count, last = (await self.db.execute(
            select(func.count(), func.max(habit_waterings.c.day)).where(
                habit_waterings.c.profile_id == profile_id, habit_waterings.c.day <= through,
            )
        )).one()
        return count, last

    # nnkienn: cây thói quen — bấm tưới lại trong ngày không cộng thêm
    async def save_watering(self, profile_id: UUID, day: date, now: datetime) -> None:
        await self.db.execute(
            pg_insert(habit_waterings).values(profile_id=profile_id, day=day, created_at=now)
            .on_conflict_do_nothing(index_elements=[
                habit_waterings.c.profile_id, habit_waterings.c.day,
            ])
        )

    # nnkienn: đọc ngày đã hoàn thành từ nhật ký, không lấy buổi dừng vì đau
    async def completed_workout_days(self, profile_id: UUID, through: date) -> tuple[date, ...]:
        workouts = await self.workouts_between(profile_id, date.min, through)
        return tuple(day for day, sessions in workouts.items()
                     if any(session.phase() == "complete" for session in sessions))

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
    ) -> dict[date, list[Workout]]:
        rows = await self.db.execute(
            select(workout_logs.c.day, workout_logs.c.details).join(
                plans, workout_logs.c.plan_id == plans.c.id,
            ).where(plans.c.profile_id == profile_id, workout_logs.c.day.between(start, end))
        )
        workouts: dict[date, list[Workout]] = defaultdict(list)
        for day, details in rows:
            workouts[day].append(workout_schema.validate_python(details))
        return workouts

    # nnkienn: điền ngày trống và đọc buổi tập, số cân theo hồ sơ và khoảng ngày
    async def report_days(
        self, profile_id: UUID, start: date, end: date, include_nutrition: bool,
    ) -> tuple[ReportDay, ...]:
        nutrition = (
            await self._nutrition_by_day(profile_id, start, end) if include_nutrition else {}
        )
        workouts = await self.workouts_between(profile_id, start, end)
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
            ))
        return tuple(points)
