from dataclasses import asdict
from datetime import date, datetime, timedelta
from typing import get_args
from uuid import UUID

from pydantic import TypeAdapter
from sqlalchemy import Numeric, Select, case, delete, func, insert, select, text, update
from sqlalchemy.dialects.postgresql import insert as upsert
from sqlalchemy.ext.asyncio import AsyncSession

from app.application.nutrition.recipes import LabelRef, Recipe, RecipeIngredient, RecipeLine
from app.domain.auth.accounts import UIMode
from app.domain.errors import NotFound
from app.domain.nutrition.meal_rescue import RescueState
from app.domain.nutrition.meals import (
    FoodLabel,
    Meal,
    MealGroup,
    MealMacros,
    MealPortion,
    MealType,
    MissingDish,
)
from app.domain.ports.meals import PhotoCorrection
from app.infrastructure.adapters.auth.models import profiles
from app.infrastructure.adapters.llm.models import ai_photo_corrections
from app.infrastructure.adapters.meals.models import (
    meal_favorites,
    meal_logs,
    meal_portions,
    meal_rescue_preferences,
    personal_recipe_items,
    personal_recipes,
)

label_schema = TypeAdapter(FoodLabel)
meal_schema = TypeAdapter(Meal)
macro_schema = TypeAdapter(MealMacros)
meal_query = select(
    meal_logs, meal_favorites.c.meal_id.is_not(None).label("is_favorite"),
).outerjoin(meal_favorites)
GROUP_ORDER = (*get_args(MealType), None)


# nnkienn: giữ tổng ngày là null nếu có bữa thiếu dữ liệu cho chất đó
def _macro_sum(key: str):
    value = meal_logs.c.macros[key].astext.cast(Numeric)
    return case((func.count(value) == func.count(), func.coalesce(func.sum(value), 0))).label(key)


# nnkienn: dùng cùng phép tổng hợp bữa đã xác nhận cho nhật ký và báo cáo
def confirmed_meal_totals(profile_id: UUID) -> Select:
    return select(
        func.coalesce(func.sum(meal_logs.c.calories), 0).label("consumed_calories"),
        func.count().label("confirmed_meals"),
        _macro_sum("protein_g"), _macro_sum("fat_g"), _macro_sum("carb_g"),
    ).select_from(meal_logs).where(
        meal_logs.c.profile_id == profile_id, meal_logs.c.confirmed_at.is_not(None),
    )


# nnkienn: đọc và ghi nhật ký theo hồ sơ trong Postgres
class SQLMealStore:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    # nnkienn: dùng cùng giao dịch với truy vấn hồ sơ và khóa chính chủ
    def transaction(self):
        return self.db.begin()

    # nnkienn: lưu giá trị đã tính để không tra lại nguồn khi xác nhận
    async def add(
        self, profile_id: UUID, meal: Meal, client_id: UUID | None = None,
        corrections: tuple[PhotoCorrection, ...] = (),
    ) -> None:
        values = meal_schema.dump_python(meal, exclude={"is_favorite", "can_save_as_recipe"})
        values.update(meal_schema.dump_python(meal, mode="json", include={"items", "macros"}))
        await self.db.execute(insert(meal_logs).values(
            profile_id=profile_id, client_id=client_id, **values,
        ))

        if corrections:
            await self.db.execute(insert(ai_photo_corrections), [
                dict(asdict(change), meal_id=meal.id, consented_at=meal.created_at)
                for change in corrections
            ])

    # nnkienn: lấy lại bản ghi cũ của đúng hồ sơ khi thiết bị gửi lại
    async def by_client_id(self, profile_id: UUID, client_id: UUID) -> Meal | None:
        row = (await self.db.execute(meal_query.where(
            meal_logs.c.profile_id == profile_id, meal_logs.c.client_id == client_id,
        ))).mappings().one_or_none()
        return meal_schema.validate_python(dict(row)) if row is not None else None

    # nnkienn: đọc đúng bữa của hồ sơ kể cả khi bữa vẫn là bản nháp
    async def get(self, profile_id: UUID, meal_id: UUID) -> Meal:
        row = (await self.db.execute(meal_query.where(
            meal_logs.c.id == meal_id, meal_logs.c.profile_id == profile_id,
        ))).mappings().one_or_none()
        if row is None:
            raise NotFound("Không tìm thấy bữa ăn.")
        return meal_schema.validate_python(dict(row))

    # nnkienn: cập nhật khẩu phần và tổng calo, giữ nguyên lần xác nhận
    async def save_portions(self, profile_id: UUID, meal: Meal) -> None:
        values = meal_schema.dump_python(meal, mode="json", include={"items", "calories", "macros"})
        await self.db.execute(update(meal_logs).where(
            meal_logs.c.id == meal.id, meal_logs.c.profile_id == profile_id,
        ).values(**values))

    # nnkienn: coalesce giữ lần xác nhận đầu tiên qua mọi lần thử lại
    async def confirm(self, profile_id: UUID, meal_id: UUID, now: datetime) -> Meal:
        row = (await self.db.execute(update(meal_logs)
               .where(meal_logs.c.id == meal_id, meal_logs.c.profile_id == profile_id)
               .values(confirmed_at=func.coalesce(meal_logs.c.confirmed_at, now))
               .returning(*meal_logs.c))).mappings().one_or_none()
        if row is None:
            raise NotFound("Không tìm thấy bữa ăn.")
        return meal_schema.validate_python(dict(row))

    # nnkienn: khẩu phần riêng của hồ sơ, khóa theo (mã món, đơn vị)
    async def portions(self, profile_id: UUID) -> dict[tuple[str, str], float]:
        rows = await self.db.execute(select(
            meal_portions.c.food_id, meal_portions.c.unit, meal_portions.c.grams,
        ).where(meal_portions.c.profile_id == profile_id))
        return {(food_id, unit): float(grams) for food_id, unit, grams in rows}

    # nnkienn: ghi đè gram mỗi đơn vị bằng khẩu phần vừa được xác nhận
    async def remember_portions(
        self, profile_id: UUID, portions: dict[MealPortion, float], now: datetime,
    ) -> None:
        if not portions:
            return
        statement = upsert(meal_portions).values([
            {"profile_id": profile_id, "food_id": portion.food_id, "unit": portion.unit,
             "grams": grams, "updated_at": now}
            for portion, grams in portions.items()
        ])
        await self.db.execute(statement.on_conflict_do_update(
            index_elements=["profile_id", "food_id", "unit"],
            set_={"grams": statement.excluded.grams, "updated_at": statement.excluded.updated_at},
        ))

    # nnkienn: thao tác xóa theo đúng phạm vi hồ sơ và có thể thử lại
    async def delete(self, profile_id: UUID, meal_id: UUID) -> None:
        await self.db.execute(delete(meal_logs).where(
            meal_logs.c.id == meal_id, meal_logs.c.profile_id == profile_id
        ))

    # nnkienn: dùng cùng phép cộng ngày cho kiểm tra và nhật ký
    async def consumed_calories(self, profile_id: UUID, day: date) -> int:
        totals = await self.db.execute(
            confirmed_meal_totals(profile_id).where(meal_logs.c.day == day)
        )
        return totals.mappings().one()["consumed_calories"]

    # nnkienn: chỉ cộng bữa đã xác nhận, kể cả các dòng ngoài trang hiện tại
    # tổng theo loại bữa xếp sáng → phụ, chưa phân loại cuối
    async def confirmed(
        self, profile_id: UUID, day: date, limit: int, offset: int
    ) -> tuple[int, MealMacros, int, tuple[Meal, ...], tuple[MealGroup, ...]]:
        conditions = (
            meal_logs.c.profile_id == profile_id, meal_logs.c.day == day,
            meal_logs.c.confirmed_at.is_not(None),
        )
        totals = (await self.db.execute(
            confirmed_meal_totals(profile_id).where(meal_logs.c.day == day)
        )).mappings().one()
        rows = (await self.db.execute(
            meal_query.where(*conditions)
            .order_by(meal_logs.c.created_at.desc(), meal_logs.c.id.desc())
            .limit(limit).offset(offset)
        )).mappings()
        meals = tuple(meal_schema.validate_python(dict(row)) for row in rows)
        groups = (await self.db.execute(
            select(meal_logs.c.meal_type, func.sum(meal_logs.c.calories), func.count())
            .where(*conditions).group_by(meal_logs.c.meal_type)
        )).all()
        return (
            totals["consumed_calories"],
            macro_schema.validate_python(dict(totals)),
            totals["confirmed_meals"],
            meals,
            tuple(sorted(
                (MealGroup(kind, int(calories), count) for kind, calories, count in groups),
                key=lambda group: GROUP_ORDER.index(group.meal_type),
            )),
        )

    # nnkienn: đếm trực tiếp trong Postgres, không lưu thêm mã hồ sơ hay bản sao nhật ký
    async def missing_dishes(
        self, known: set[str], now: datetime, limit: int,
    ) -> tuple[MissingDish, ...]:
        rows = await self.db.execute(text("""
            WITH names AS (
                SELECT profile_id, confirmed_at,
                       lower(normalize(item->'food'->>'name', NFKD)) AS raw_name
                FROM meal_logs CROSS JOIN LATERAL jsonb_array_elements(items) AS item
                WHERE confirmed_at <= :now
                  AND item->'food'->>'recipe_id' IS NULL
                  AND item->'food'->>'nutrition_source' IN ('manual', 'ai_estimate')
            ), normalized AS (
                SELECT profile_id, confirmed_at, trim(regexp_replace(
                    regexp_replace(replace(raw_name, 'đ', 'd'), :marks, '', 'g'),
                    '[^a-z0-9]+', ' ', 'g'
                )) AS name
                FROM names
                WHERE raw_name !~ '[@]|([0-9][ .+-]*){7}'
            )
            SELECT name, count(DISTINCT profile_id) AS profile_count,
                   count(*) FILTER (WHERE confirmed_at > :week) AS count_7d,
                   count(*) FILTER (WHERE confirmed_at > :month) AS count_30d
            FROM normalized
            WHERE name ~ '[a-z]' AND name <> ALL(:known)
            GROUP BY name
            ORDER BY profile_count DESC, count_30d DESC, count_7d DESC, name
            LIMIT :limit
        """), {
            "now": now, "week": now - timedelta(days=7), "month": now - timedelta(days=30),
            "marks": "[\u0300-\u036f]", "known": list(known), "limit": limit,
        })
        return tuple(MissingDish(**row) for row in rows.mappings())

    # nnkienn: đánh dấu sau khi khóa hồ sơ và kiểm tra bữa chính chủ
    async def set_favorite(self, meal_id: UUID, enabled: bool) -> None:
        if enabled:
            await self.db.execute(upsert(meal_favorites).values(
                meal_id=meal_id,
            ).on_conflict_do_nothing())
        else:
            await self.db.execute(delete(meal_favorites).where(meal_favorites.c.meal_id == meal_id))

    # nnkienn: lấy bữa yêu thích mới đánh dấu trước
    async def favorites(self, profile_id: UUID) -> tuple[Meal, ...]:
        rows = (await self.db.execute(meal_query.where(
            meal_logs.c.profile_id == profile_id, meal_logs.c.confirmed_at.is_not(None),
            meal_favorites.c.meal_id.is_not(None),
        ).order_by(meal_favorites.c.created_at.desc(), meal_logs.c.id.desc()))).mappings()
        return tuple(meal_schema.validate_python(dict(row)) for row in rows)

    # nnkienn: bữa đã xác nhận mới nhất trên mọi ngày, để ghi lại nhanh
    async def recent_confirmed(self, profile_id: UUID, limit: int) -> tuple[Meal, ...]:
        rows = (await self.db.execute(
            meal_query.where(
                meal_logs.c.profile_id == profile_id, meal_logs.c.confirmed_at.is_not(None),
            ).order_by(meal_logs.c.confirmed_at.desc(), meal_logs.c.id.desc()).limit(limit)
        )).mappings()
        return tuple(meal_schema.validate_python(dict(row)) for row in rows)

    # nnkienn: dùng chế độ thật của hồ sơ, mặc định bật khi chưa có lựa chọn gợi ý
    async def rescue_state(self, profile_id: UUID) -> tuple[RescueState, UIMode]:
        row = (await self.db.execute(
            select(profiles.c.ui_mode, *meal_rescue_preferences.c)
            .select_from(profiles.outerjoin(meal_rescue_preferences))
            .where(profiles.c.id == profile_id)
        )).mappings().one()
        state = (RescueState(row["enabled"], row["hidden_on"],
                             {day: tuple(ids) for day, ids in row["history"].items()})
                 if row["profile_id"] is not None else RescueState())
        return state, row["ui_mode"]

    # nnkienn: ghi dưới cùng khóa hồ sơ với các thao tác bữa ăn
    async def save_rescue(self, profile_id: UUID, state: RescueState) -> None:
        values = asdict(state)
        statement = upsert(meal_rescue_preferences).values(profile_id=profile_id, **values)
        await self.db.execute(statement.on_conflict_do_update(
            index_elements=[meal_rescue_preferences.c.profile_id], set_=values,
        ))

    # nnkienn: đọc món và thành phần trong một truy vấn, theo thứ tự đã lưu
    async def recipes(self, profile_id: UUID, ids: set[UUID] | None = None) -> list[Recipe]:
        recipes, items = personal_recipes, personal_recipe_items
        query = select(recipes, items).join(items).where(recipes.c.profile_id == profile_id)
        if ids is not None:
            query = query.where(recipes.c.id.in_(ids))
        rows = await self.db.execute(query.order_by(
            recipes.c.updated_at.desc(), recipes.c.id, items.c.position,
        ))
        grouped: dict[tuple[UUID, str, int], list[RecipeLine]] = {}
        for row in rows:
            grouped.setdefault((row.id, row.name, row.servings), []).append(RecipeLine(
                row.food_id, label_schema.validate_python(row.label),
                row.grams or row.other_amount, row.item_id,
            ))
        return [Recipe(*key, tuple(lines)) for key, lines in grouped.items()]

    # nnkienn: mỗi nhãn nhập theo gram lấy lần xác nhận gần nhất của chính hồ sơ
    async def labels(self, profile_id: UUID) -> list[RecipeIngredient]:
        rows = await self.db.execute(text("""
            SELECT DISTINCT ON (item->'food') id, pos - 1 AS position, item->'food' AS label
            FROM meal_logs CROSS JOIN LATERAL
                jsonb_array_elements(items) WITH ORDINALITY AS parts(item, pos)
            WHERE profile_id = :profile AND confirmed_at IS NOT NULL
              AND item->'food'->>'nutrition_source' = 'manual'
              AND item->'food'->>'unit' = 'g'
            ORDER BY item->'food', confirmed_at DESC, id, pos
        """), {"profile": profile_id})
        return [RecipeIngredient(LabelRef(meal_id=row.id, position=row.position),
                                 label_schema.validate_python(row.label), 100) for row in rows]

    # nnkienn: thay nguyên liệu dưới khoá hồ sơ, giữ nguyên thời điểm tạo
    async def save_recipe(self, profile_id: UUID, recipe: Recipe, editing: bool) -> None:
        recipes, items = personal_recipes, personal_recipe_items
        values = dict(name=recipe.name, servings=recipe.servings, updated_at=func.now())
        if editing:
            updated = await self.db.scalar(update(recipes).where(
                recipes.c.profile_id == profile_id, recipes.c.id == recipe.id,
            ).values(**values).returning(recipes.c.id))
            if updated is None:
                raise NotFound("Không tìm thấy món nhà mình.")
            await self.db.execute(delete(items).where(items.c.recipe_id == recipe.id))
        else:
            await self.db.execute(insert(recipes).values(
                id=recipe.id, profile_id=profile_id, created_at=func.now(), **values,
            ))
        await self.db.execute(insert(items), [
            dict(recipe_id=recipe.id, item_id=line.item_id, position=i, food_id=line.food_id,
                 label=label_schema.dump_python(line.label, mode="json"),
                 grams=line.amount if line.label.unit == "g" else None,
                 other_amount=line.amount if line.label.unit != "g" else None)
            for i, line in enumerate(recipe.items)
        ])

    # nnkienn: giới hạn xoá theo hồ sơ, khoá ngoại xoá các dòng con
    async def delete_recipe(self, profile_id: UUID, recipe_id: UUID) -> None:
        table = personal_recipes
        deleted = await self.db.scalar(delete(table).where(
            table.c.profile_id == profile_id, table.c.id == recipe_id,
        ).returning(table.c.id))
        if deleted is None:
            raise NotFound("Không tìm thấy món nhà mình.")
