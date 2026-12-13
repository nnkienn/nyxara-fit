import argparse
import asyncio
import json
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import Literal

from pydantic import BaseModel, NonNegativeInt, TypeAdapter, field_validator
from sqlalchemy.ext.asyncio import AsyncSession

from app.application.nutrition.food_search import FoodSearch
from app.config import FIXTURE_DIRECTORY, get_service_settings
from app.infrastructure.adapters.meals.catalog import (
    FixtureDish,
    build_dishes,
    load_foods,
    seeded_foods,
    seeded_ids,
)
from app.infrastructure.database import create_database_engine


# nnkienn: chỉ người duyệt mới đổi trạng thái trong tệp nháp
class Review(BaseModel, extra="forbid"):
    status: Literal["draft", "approved"]
    reviewer_note: str


# nnkienn: giữ thông tin duyệt ngoài dữ liệu phát hành
class Draft(FixtureDish):
    review: Review
    reference_kcal_range: tuple[NonNegativeInt, NonNegativeInt] | None = None

    # nnkienn: khoảng tham chiếu tính cho một khẩu phần chuẩn
    @field_validator("reference_kcal_range")
    @classmethod
    def ordered_range(cls, value):
        if value and value[0] > value[1]:
            raise ValueError("Khoảng tham chiếu kcal bị đảo.")
        return value


# nnkienn: ghi xong tệp tạm trước khi thay bản gốc để tránh cắt mất công thức
def write_records(path: Path, records: list[dict]) -> None:
    with NamedTemporaryFile("w", dir=path.parent, encoding="utf-8", delete=False) as target:
        json.dump(records, target, indent=2, ensure_ascii=False)
        target.write("\n")
    temp = Path(target.name)
    temp.chmod(path.stat().st_mode)
    temp.replace(path)


# nnkienn: dùng cùng kho và khẩu phần với API, chỉ kết nối DB khi có mã USDA
async def review_dishes(root: Path, promote: bool) -> None:
    live_path = root / "dishes.json"
    draft_path = root / "dish_drafts.json"
    live = json.loads(live_path.read_bytes())
    pending = json.loads(draft_path.read_bytes())
    drafts = TypeAdapter(list[Draft]).validate_python(pending)
    records = TypeAdapter(list[FixtureDish]).validate_python(live) + drafts
    foods = load_foods(root / "foods.json", root / "food_portions.json")
    ids = seeded_ids(records, foods)
    if ids:
        engine = create_database_engine(get_service_settings())
        try:
            async with AsyncSession(engine) as db:
                foods.update(await seeded_foods(db, ids))
        finally:
            await engine.dispose()

    dishes = build_dishes(records, foods)
    names = {key: (food.label.name, *food.aliases) for key, food in foods.items()}
    names.update({row.id: (row.name_vi, *row.aliases) for row in records})
    search = FoodSearch(names, None)
    owners: dict[str, set[str]] = {}
    for key, aliases in search.normalized.items():
        for alias in aliases:
            owners.setdefault(alias, set()).add(key)

    print("Món | Trạng thái | Khẩu phần | kcal | Đạm (g) | Béo (g) | Carb (g) | Cảnh báo")
    for row in drafts:
        clashes = [f"alias trùng '{alias}' với {', '.join(sorted(others))}"
                   for alias in dict.fromkeys(search.normalized[row.id])
                   if (others := owners[alias] - {row.id})]
        for serving in dishes[row.id].portions:
            if serving.size != "medium":
                continue
            item = serving.item
            macros = item.macros
            warnings = clashes.copy()
            if row.reference_kcal_range:
                low, high = row.reference_kcal_range
                if not low <= item.calories <= high:
                    warnings.append(f"ngoài khoảng {low}–{high} kcal")
            print(f"{row.name_vi} | {row.review.status} | 1 {serving.unit} ({item.amount:g} g) | "
                  f"{item.calories} | {macros.protein_g} | {macros.fat_g} | {macros.carb_g} | "
                  f"{', '.join(warnings)}")

    if promote:
        approved, remaining = [], []
        for data, row in zip(pending, drafts, strict=True):
            if row.review.status == "approved":
                approved.append({k: v for k, v in data.items()
                                 if k not in {"review", "reference_kcal_range"}})
            else:
                remaining.append(data)
        if approved:
            write_records(live_path, live + approved)
            write_records(draft_path, remaining)
        print(f"Đã chuyển {len(approved)} món.")


# nnkienn: mặc định chỉ đọc và báo lỗi dữ liệu cho người biên tập
def main() -> None:
    parser = argparse.ArgumentParser(description="Kiểm tra công thức món Việt.")
    parser.add_argument("--promote", action="store_true", help="Chuyển món đã duyệt sang kho.")
    args = parser.parse_args()
    try:
        asyncio.run(review_dishes(FIXTURE_DIRECTORY, args.promote))
    except (ValueError, OSError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
