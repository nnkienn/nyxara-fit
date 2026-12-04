from pathlib import Path
from typing import Annotated

from pydantic import BaseModel, Field, TypeAdapter

from app.application.meals import CatalogFood
from app.domain.meals import FoodLabel


# nnkienn: kiểm dữ liệu calo theo 100 g và số định danh USDA khi khởi động
class FoodRecord(BaseModel):
    id: str
    name: str
    aliases: tuple[str, ...]
    kcal: Annotated[float, Field(ge=0, le=900, allow_inf_nan=False)]
    fdc_id: Annotated[int, Field(gt=0)]


# nnkienn: dùng kho cùng nguồn cho gợi ý và lưu bữa ăn
def load_foods(path: Path) -> dict[str, CatalogFood]:
    records = TypeAdapter(list[FoodRecord]).validate_json(path.read_bytes())
    foods = {
        record.id: CatalogFood(record.id, FoodLabel(
            record.name, record.kcal, 100, "g",
            source_url=f"https://fdc.nal.usda.gov/food-details/{record.fdc_id}/nutrients",
        ), record.aliases)
        for record in records
    }
    if not foods or len(foods) != len(records):
        raise ValueError("Kho món ăn trống hoặc có mã trùng.")
    return foods
