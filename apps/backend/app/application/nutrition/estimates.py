import asyncio
import json
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Annotated, Literal
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, TypeAdapter

from app.application.nutrition.food_search import FoodSearch
from app.application.prompts.dish_estimates import DISH_ANALYSIS_V1, DISH_USDA_MATCH_V1
from app.domain.nutrition.dishes import Dish, Ingredient
from app.domain.nutrition.estimates import (
    DishEstimate,
    RecipeTrial,
    checked_trial,
    summarize_estimate,
)
from app.domain.nutrition.meals import MealItem
from app.domain.ports.llm import LLMClient, LLMUnavailable
from app.domain.ports.meals import EstimateStore


# nnkienn: phản hồi xem trước, mã ước tính chỉ dùng để xác nhận ở backend
@dataclass(frozen=True)
class NutritionQuote:
    status: Literal["review", "manual"]
    item: MealItem | None = None
    dish_id: str | None = None
    estimate: DishEstimate | None = None
    message: str | None = None


# nnkienn: cho model ước lượng gram, cấm mọi trường calo và macro
class IngredientGuess(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    grams: Annotated[float, Field(gt=0, le=1200, allow_inf_nan=False)]


# nnkienn: giới hạn công thức trong một khẩu phần và hai nhóm mật độ
class Analysis(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    dish_class: Literal["solid", "soup"]
    ingredients: Annotated[list[IngredientGuess], Field(min_length=1, max_length=12)]


# nnkienn: cùng một đường phân tích phục vụ bản xem trước và bộ đo E7
class DishEstimator:
    # nnkienn: chia sẻ hạ tầng embedding tìm món và nguồn USDA đã seed
    def __init__(self, store: EstimateStore, search: FoodSearch, embedding_model: str) -> None:
        self.store = store
        self.search = search
        self.embedding_model = embedding_model

    # nnkienn: chốt ứng viên bằng enum riêng cho mỗi nguyên liệu, kiểm lại mã model trả
    async def _trial(
        self, name: str, examples: list[dict], model: LLMClient, *, allow_backup: bool,
    ) -> RecipeTrial:
        raw = await model.complete_json(
            DISH_ANALYSIS_V1, json.dumps({"dish": name, "examples": examples}, ensure_ascii=False),
            schema=Analysis.model_json_schema(),
        )
        analysis = Analysis.model_validate_json(raw)
        candidates = {}
        for index, part in enumerate(analysis.ingredients):
            key = str(index)
            vector = await self.search.embed_query(part.name, allow_backup=allow_backup)
            rows = await self.store.nearest_usda(vector, self.embedding_model)
            if len(rows) != 5:
                raise LLMUnavailable
            candidates[key] = {item.fdc_id: item.label for item in rows}
        schema = {
            "type": "object", "additionalProperties": False, "required": list(candidates),
            "properties": {
                key: {"type": "integer", "enum": list(items)} for key, items in candidates.items()
            },
        }
        raw = await model.complete_json(
            DISH_USDA_MATCH_V1, json.dumps({
                str(i): {"ingredient": part.name, "options": {
                    fdc_id: label.name for fdc_id, label in candidates[str(i)].items()
                }}
                for i, part in enumerate(analysis.ingredients)
            }, ensure_ascii=False), schema=schema,
        )
        choices = TypeAdapter(dict[str, int]).validate_json(raw, strict=True)
        if choices.keys() != candidates.keys() or any(
            value not in candidates[key] for key, value in choices.items()
        ):
            raise ValueError("Mã USDA nằm ngoài ứng viên.")
        ingredients = tuple(Ingredient(
            f"usda-{choices[str(i)]}", part.grams, candidates[str(i)][choices[str(i)]].name,
        ) for i, part in enumerate(analysis.ingredients))
        labels = {f"usda-{fdc_id}": candidates[key][fdc_id] for key, fdc_id in choices.items()}
        return checked_trial(name, analysis.dish_class, ingredients, labels)

    # nnkienn: ba kết quả hợp lý, mỗi lần thử lại một lần khi phân tích hoặc chọn mã sai
    async def analyze(
        self, name: str, dishes: dict[str, Dish], local: LLMClient | None,
        backup: Callable[[], Awaitable[LLMClient | None]] | None = None,
    ) -> DishEstimate | None:
        if self.search.embedder is None or (local is None and backup is None):
            return None
        try:
            async with asyncio.timeout(90):
                active = local or (await backup() if backup else None)
                if active is None:
                    return None
                nearest = await self.search.nearby_examples(
                    name, set(dishes), allow_backup=local is None,
                )
                if len(nearest) < min(3, len(dishes)):
                    return None
                examples = [
                    {"dish": dishes[key].name_vi, "ingredients": [
                        {"name": part.name or self.search.labels.get(
                            part.food_id, (part.food_id.replace("-", " "),),
                        )[0], "grams": part.grams}
                        for part in dishes[key].ingredients
                    ]}
                    for key in nearest
                ]
                backup_lock = asyncio.Lock()
                backup_checked = False
                backup_model: LLMClient | None = None

                # nnkienn: khi nhiều lần đo cùng lỗi, chỉ đọc đồng ý dự phòng một lần
                async def fallback() -> LLMClient | None:
                    nonlocal backup_checked, backup_model
                    async with backup_lock:
                        if not backup_checked:
                            try:
                                backup_model = await backup() if backup else None
                            except LLMUnavailable:
                                pass
                            backup_checked = True
                        return backup_model

                # nnkienn: mỗi lần đo thử lại một lần và trả trạng thái thất bại riêng
                async def measure(initial: LLMClient) -> RecipeTrial | None:
                    try:
                        return await self._trial(
                            name, examples, initial, allow_backup=initial is not local,
                        )
                    except LLMUnavailable:
                        if initial is not local:
                            return None
                        retry = await fallback()
                        if retry is None:
                            return None
                    except ValueError:
                        retry = initial
                    try:
                        return await self._trial(
                            name, examples, retry, allow_backup=retry is not local,
                        )
                    except (LLMUnavailable, ValueError):
                        return None

                # Để các truy vấn USDA đang dùng cùng giao dịch hoàn tất khi một lần đo sai.
                async with asyncio.TaskGroup() as group:
                    tasks = tuple(group.create_task(measure(active)) for _ in range(3))
                first, second, third = (task.result() for task in tasks)
                if first is None or second is None or third is None:
                    return None
                return summarize_estimate(uuid4(), (first, second, third))
        except (TimeoutError, LLMUnavailable, ValueError):
            return None
