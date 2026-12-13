import re
from collections.abc import Sequence
from hashlib import sha256
from pathlib import Path
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, field_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.application.nutrition.meals import CatalogFood, FoodPortion
from app.domain.nutrition.dishes import (
    SIZE_FACTORS,
    Dish,
    DishCatalogExport,
    DishOption,
    Ingredient,
    apply_dish_options,
    dish_serving,
    recipe_label,
)
from app.domain.nutrition.meals import FoodLabel, MealMacros
from app.infrastructure.adapters.exercises.catalog import upsert_catalog_rows
from app.infrastructure.adapters.meals.estimates import usda_food
from app.infrastructure.adapters.meals.models import dishes as dishes_table
from app.infrastructure.adapters.meals.models import usda_foods

Grams = Annotated[float, Field(ge=0, le=100, allow_inf_nan=False)]


# nnkienn: kiểm dữ liệu calo theo 100 g và số định danh USDA khi khởi động
class FoodRecord(BaseModel):
    id: str
    name: str
    aliases: tuple[str, ...]
    # Mỡ bò USDA SR Legacy 171400 có 902 kcal trên 100 g.
    kcal: Annotated[float, Field(ge=0, le=902, allow_inf_nan=False)]
    fdc_id: Annotated[int, Field(gt=0)]
    protein_g: Grams
    fat_g: Grams
    carb_g: Grams


# nnkienn: gram của một chén, quả, ly… lấy từ khẩu phần đo của USDA FDC
class PortionRecord(BaseModel):
    food_id: str
    unit: str
    grams: Annotated[float, Field(gt=0, le=3000, allow_inf_nan=False)]
    source: str


# nnkienn: dùng kho cùng nguồn cho gợi ý và lưu bữa ăn, gắn bảng khẩu phần theo mã món
def load_foods(path: Path, portions_path: Path) -> dict[str, CatalogFood]:
    records = TypeAdapter(list[FoodRecord]).validate_json(path.read_bytes())
    portions: dict[str, list[FoodPortion]] = {}
    for row in TypeAdapter(list[PortionRecord]).validate_json(portions_path.read_bytes()):
        portions.setdefault(row.food_id, []).append(FoodPortion(row.unit, row.grams, row.source))
    if not portions.keys() <= {record.id for record in records}:
        raise ValueError("Bảng khẩu phần có mã món không có trong kho.")
    foods = {
        record.id: CatalogFood(record.id, FoodLabel(
            record.name, record.kcal, 100, "g",
            source_url=f"https://fdc.nal.usda.gov/food-details/{record.fdc_id}/nutrients",
            macros=MealMacros(record.protein_g, record.fat_g, record.carb_g),
            nutrition_source="usda",
        ), record.aliases, tuple(portions.get(record.id, ())))
        for record in records
    }
    if not foods or len(foods) != len(records):
        raise ValueError("Kho món ăn trống hoặc có mã trùng.")
    return foods


# nnkienn: đọc khẩu phần chuẩn của món Việt từ công thức biên tập
class DishPortionRecord(BaseModel):
    unit: str
    grams: Annotated[float, Field(gt=0, le=2000, allow_inf_nan=False)]


# nnkienn: kiểm trường công thức khi nạp danh mục
class DishRecord(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    id: str
    name_vi: str
    aliases: tuple[str, ...]
    ingredients: Annotated[tuple[Ingredient, ...], Field(min_length=1)]
    portions: Annotated[tuple[DishPortionRecord, ...], Field(min_length=1)]
    options: tuple[DishOption, ...]
    suggestible: bool
    steps: Annotated[tuple[str, ...], Field(max_length=5)]
    source: str


# nnkienn: tính các cỡ từ công thức khi nạp để dùng cho mọi consumer
def build_dishes(records: Sequence[DishRecord], foods: dict[str, CatalogFood]) -> dict[str, Dish]:
    if not records:
        raise ValueError("Kho món Việt trống.")
    labels = {key: food.label for key, food in foods.items()}
    dishes = {}
    for row in records:
        if row.id == "other" or row.id in dishes or row.id in foods:
            raise ValueError(f"Mã món trùng hoặc không hợp lệ: {row.id}")
        if any(part.grams <= 0 for part in row.ingredients):
            raise ValueError(f"Gram nguyên liệu phải dương: {row.id}")
        if len({option.id for option in row.options}) != len(row.options):
            raise ValueError(f"Mã tuỳ chọn lặp: {row.id}")
        if len({portion.unit for portion in row.portions}) != len(row.portions):
            raise ValueError(f"Đơn vị khẩu phần lặp: {row.id}")
        label = recipe_label(row.name_vi, row.ingredients, labels)
        for option in row.options:
            recipe_label(row.name_vi, apply_dish_options(row.ingredients, (option,)), labels)
        portions = tuple(
            dish_serving(label, portion.unit, portion.grams, size)
            for portion in row.portions for size in SIZE_FACTORS
        )
        dishes[row.id] = Dish(
            row.id, row.name_vi, row.aliases, row.ingredients, portions, row.options,
            row.suggestible, row.steps, row.source,
        )
    return dishes


# nnkienn: kho biên tập tách khỏi các công thức approved- do quản trị viên duyệt trong DB
class FixtureDish(DishRecord):
    steps: Annotated[tuple[str, ...], Field(min_length=3, max_length=5)]

    # nnkienn: tránh trùng miền mã do kho quản trị cấp
    @field_validator("id")
    @classmethod
    def fixture_id(cls, value: str) -> str:
        if not value.strip() or value.startswith("approved-"):
            raise ValueError(f"Mã món biên tập không hợp lệ: {value}")
        return value


# nnkienn: kiểm cả nguyên liệu chỉ có trong tuỳ chọn trước khi tính khẩu phần
def seeded_ids(records: Sequence[DishRecord], foods: dict[str, CatalogFood]) -> set[int]:
    ids = set()
    for row in records:
        for group in (row, *row.options):
            for part in group.ingredients:
                key = part.food_id
                if key in foods:
                    continue
                match = re.fullmatch(r"usda-([1-9][0-9]*)", key)
                if not match:
                    raise ValueError(f"{row.id}: thiếu food_id {key}")
                ids.add(int(match[1]))
    return ids


# nnkienn: lấy đúng nhãn đủ bốn chỉ số đã nạp bằng seed_usda
async def seeded_foods(db: AsyncSession, ids: set[int]) -> dict[str, CatalogFood]:
    if not ids:
        return {}
    c = usda_foods.c
    rows = await db.execute(select(c.fdc_id, c.name, c.kcal, c.protein_g, c.fat_g, c.carb_g).where(
        c.fdc_id.in_(ids), c.kcal.is_not(None), c.protein_g.is_not(None),
        c.fat_g.is_not(None), c.carb_g.is_not(None),
    ))
    foods = {f"usda-{item.fdc_id}": CatalogFood(f"usda-{item.fdc_id}", item.label, ())
             for item in map(usda_food, rows)}
    missing = {f"usda-{key}" for key in ids} - foods.keys()
    if missing:
        raise ValueError(f"Thiếu food_id hoặc dinh dưỡng USDA: {', '.join(sorted(missing))}")
    return foods


# nnkienn: cập nhật các dòng từ công thức biên tập rồi đọc bản ghi đang phát hành
async def load_dishes(
    db: AsyncSession, path: Path, foods: dict[str, CatalogFood],
) -> dict[str, Dish]:
    schema = TypeAdapter(list[FixtureDish])
    records = schema.validate_json(path.read_bytes())
    foods.update(await seeded_foods(db, seeded_ids(records, foods)))
    checked = build_dishes(records, foods)
    await upsert_catalog_rows(
        db, dishes_table, "id",
        [row.model_dump(mode="json") for row in sorted(records, key=lambda row: row.id)],
    )
    rows = (await db.execute(select(dishes_table).where(dishes_table.c.id.in_(checked)))).mappings()
    by_id = {row["id"]: dict(row) for row in rows}
    return build_dishes(schema.validate_python([by_id[dish_id] for dish_id in checked]), foods)


# nnkienn: đổi phiên bản khi công thức, nguyên liệu hoặc số dinh dưỡng xuất ra đổi
def export_catalog(dishes: dict[str, Dish]) -> DishCatalogExport:
    entries = tuple(dishes.values())
    content = TypeAdapter(tuple[Dish, ...]).dump_json(entries)
    return DishCatalogExport(sha256(content).hexdigest(), entries)



# nnkienn: đọc món đã duyệt từ Postgres để có hiệu lực cả trên tiến trình API khác
async def approved_dishes(db: AsyncSession) -> dict[str, Dish]:
    rows = await db.execute(select(dishes_table).where(
        dishes_table.c.id.like("approved-%"),
    ).order_by(dishes_table.c.id))
    records = [DishRecord.model_validate(dict(row)) for row in rows.mappings()]
    if not records:
        return {}
    foods = await seeded_foods(db, seeded_ids(records, {}))
    return build_dishes(records, foods)
