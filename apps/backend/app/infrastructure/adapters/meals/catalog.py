from pathlib import Path
from typing import Annotated

from pydantic import BaseModel, Field, TypeAdapter

from app.application.meals import CatalogFood, FoodPortion
from app.domain.meals import FoodLabel, MealMacros

Grams = Annotated[float, Field(ge=0, le=100, allow_inf_nan=False)]


# nnkienn: kiểm dữ liệu calo theo 100 g và số định danh USDA khi khởi động
class FoodRecord(BaseModel):
    id: str
    name: str
    aliases: tuple[str, ...]
    kcal: Annotated[float, Field(ge=0, le=900, allow_inf_nan=False)]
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
        ), record.aliases, tuple(portions.get(record.id, ())))
        for record in records
    }
    if not foods or len(foods) != len(records):
        raise ValueError("Kho món ăn trống hoặc có mã trùng.")
    return foods
