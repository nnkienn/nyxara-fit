from asyncio import Lock
from datetime import datetime, timedelta
from uuid import UUID

from pydantic import TypeAdapter
from sqlalchemy import cast, func, insert, select, update
from sqlalchemy.dialects.postgresql import insert as upsert
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.errors import HealthConflict, NotFound
from app.domain.nutrition.estimates import (
    DishCandidate,
    DishEstimate,
    PhotoQuality,
    USDAFood,
    approved_ingredients,
    candidate_grams,
    photo_quality,
)
from app.domain.nutrition.meals import FoodLabel, MealMacros
from app.infrastructure.adapters.meals.models import (
    Vector,
    dish_candidate_votes,
    dish_candidates,
    dish_estimates,
    dishes,
    meal_logs,
    usda_foods,
)

estimate_schema = TypeAdapter(DishEstimate)


# nnkienn: ánh xạ nhãn USDA theo 100 g từ truy vấn pgvector
def usda_food(row) -> USDAFood:
    return USDAFood(row.fdc_id, FoodLabel(
        row.name, row.kcal, 100, "g",
        source_url=f"https://fdc.nal.usda.gov/food-details/{row.fdc_id}/nutrients",
        macros=MealMacros(row.protein_g, row.fat_g, row.carb_g), nutrition_source="usda",
    ))


# nnkienn: dùng cùng giao dịch hồ sơ để ghi lượt xác nhận và kết quả duyệt
class SQLEstimateStore:
    # nnkienn: dùng kết nối chung với nhật ký, không mở giao dịch lồng
    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.lookup_lock = Lock()

    # nnkienn: tuần tự hoá lần phân tích đầu của cùng tên món
    async def lock_estimate(self, key: str) -> None:
        await self.db.execute(select(func.pg_advisory_xact_lock(
            func.hashtextextended(f"dish-estimate:{key}", 0),
        )))

    # nnkienn: xem bộ nhớ đệm theo tên món đã chuẩn hoá
    async def cached_estimate(self, key: str) -> DishEstimate | None:
        row = await self.db.scalar(select(dish_estimates.c.data).where(
            dish_estimates.c.name_key == key,
        ))
        return estimate_schema.validate_python(row) if row is not None else None

    # nnkienn: chỉ cho ghi theo mã kết quả đã tính ở backend
    async def estimate_by_id(self, key: UUID) -> DishEstimate:
        row = await self.db.scalar(select(dish_estimates.c.data).where(dish_estimates.c.id == key))
        if row is None:
            raise NotFound("Không tìm thấy ước tính món ăn.")
        return estimate_schema.validate_python(row)

    # nnkienn: lưu công thức trung vị và sai số, không kèm hồ sơ
    async def save_estimate(self, key: str, estimate: DishEstimate) -> None:
        await self.db.execute(insert(dish_estimates).values(
            id=estimate.id, name_key=key, data=estimate_schema.dump_python(estimate, mode="json"),
        ))

    # nnkienn: tìm đúng năm bản ghi dùng được gần nhất trong cùng không gian vector
    async def nearest_usda(self, vector: list[float], model: str) -> tuple[USDAFood, ...]:
        c = usda_foods.c
        # Ba lần đo dùng chung AsyncSession và giao dịch khóa theo tên món.
        async with self.lookup_lock:
            rows = await self.db.execute(select(
                c.fdc_id, c.name, c.kcal, c.protein_g, c.fat_g, c.carb_g,
            ).where(
                c.embedding_model == model, func.vector_dims(c.embedding) == len(vector),
                c.kcal.is_not(None), c.protein_g.is_not(None), c.fat_g.is_not(None),
                c.carb_g.is_not(None),
            ).order_by(c.embedding.op("<=>")(cast(str(vector), Vector())), c.fdc_id).limit(5))
        return tuple(usda_food(row) for row in rows)

    # nnkienn: tối đa một lượt gram hợp lệ mỗi hồ sơ, chỉ khi ứng viên vẫn chờ
    async def vote(self, estimate: DishEstimate, profile_id: UUID, grams: float) -> None:
        c = dish_candidates.c
        await self.db.execute(upsert(dish_candidates).values(
            estimate_id=estimate.id,
        ).on_conflict_do_nothing())
        status = await self.db.scalar(select(c.status).where(
            c.estimate_id == estimate.id,
        ).with_for_update())
        if status == "pending":
            await self.db.execute(upsert(dish_candidate_votes).values(
                estimate_id=estimate.id, profile_id=profile_id, grams=grams,
            ).on_conflict_do_update(
                index_elements=["estimate_id", "profile_id"], set_={"grams": grams},
            ))

    # nnkienn: dùng chung điều kiện đủ năm hồ sơ cho cả danh sách và thao tác duyệt
    def _eligible_candidates(self):
        votes = dish_candidate_votes.c
        confirmed = select(
            votes.estimate_id, func.array_agg(votes.grams).label("grams"),
        ).group_by(votes.estimate_id).having(func.count() >= 5).subquery()
        current = dish_candidates.c
        return select(dish_estimates.c.data, confirmed.c.grams).select_from(
            dish_candidates.join(confirmed, confirmed.c.estimate_id == current.estimate_id)
            .join(dish_estimates, dish_estimates.c.id == current.estimate_id)
        ).where(current.status == "pending")

    # nnkienn: chỉ chuyển kết quả đã đủ hồ sơ thành dữ liệu quản trị
    def _candidate(self, row, status: str) -> DishCandidate:
        return DishCandidate(
            estimate_schema.validate_python(row.data),
            len(row.grams), candidate_grams(row.grams), status,
        )

    # nnkienn: đọc các ứng viên đủ lượt cùng số gram trong một truy vấn
    async def candidates(self) -> tuple[DishCandidate, ...]:
        rows = await self.db.execute(
            self._eligible_candidates().order_by(dish_candidates.c.estimate_id)
        )
        return tuple(self._candidate(row, "pending") for row in rows)

    # nnkienn: chỉ nhánh duyệt có quyền chép công thức vào kho món
    async def review(self, key: UUID, approved: bool) -> DishCandidate:
        c = dish_candidates.c
        entry = await self.db.scalar(select(c.status).where(c.estimate_id == key).with_for_update())
        if entry is None:
            raise NotFound("Không tìm thấy món chờ duyệt.")
        status = "approved" if approved else "rejected"
        if entry != "pending":
            raise HealthConflict("Món này đã được duyệt.")
        row = (await self.db.execute(
            self._eligible_candidates().where(c.estimate_id == key)
        )).one_or_none()
        if row is None:
            raise NotFound("Món chưa đủ lượt xác nhận để duyệt.")
        candidate = self._candidate(row, status)
        if approved:
            recipe = candidate.estimate.recipe
            await self.db.execute(insert(dishes).values(
                id=f"approved-{key.hex}", name_vi=recipe.label.name, aliases=[],
                ingredients=[{"food_id": part.food_id, "grams": part.grams, "name": part.name}
                             for part in approved_ingredients(candidate)],
                portions=[{"unit": "phần", "grams": candidate.median_grams}],
                options=[], suggestible=False, steps=[],
                source="Công thức từ nguyên liệu USDA, đã được duyệt.",
            ))
        await self.db.execute(update(dish_candidates).where(c.estimate_id == key).values(
            status=status,
        ))
        return candidate

    # nnkienn: đếm bữa ảnh đã xác nhận theo thời điểm lưu trong bảy ngày qua
    async def photo_quality(self, now: datetime) -> PhotoQuality:
        c = meal_logs.c
        total, changed = (await self.db.execute(select(
            func.count(c.photo_first_changed), func.count().filter(c.photo_first_changed.is_(True)),
        ).where(c.confirmed_at > now - timedelta(days=7), c.confirmed_at <= now))).one()
        return photo_quality(total, changed)
