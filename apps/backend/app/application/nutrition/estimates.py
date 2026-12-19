import asyncio
import json
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Annotated, Literal, Self
from uuid import UUID, uuid4

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, TypeAdapter, model_validator

from app.application.ai_calls import attempt
from app.application.nutrition.food_search import FoodSearch
from app.application.prompts.dish_estimates import DISH_ANALYSIS_V1, DISH_USDA_MATCH_V2
from app.domain.nutrition.dishes import Dish, Ingredient
from app.domain.nutrition.estimates import (
    DishEstimate,
    RecipeTrial,
    checked_trial,
    photo_recipe_label,
    summarize_estimate,
)
from app.domain.nutrition.meals import FoodLabel, MealItem
from app.domain.ports.llm import Embedder, LLMClient, LLMUnavailable
from app.domain.ports.meals import EstimateStore


# nnkienn: phản hồi xem trước, mã ước tính chỉ dùng để xác nhận ở backend
@dataclass(frozen=True)
class NutritionQuote:
    status: Literal["review", "manual"]
    item: MealItem | None = None
    dish_id: str | None = None
    estimate: DishEstimate | None = None
    message: str | None = None
    photo_estimate_id: UUID | None = None
    draft_source: Literal["photo_estimate", "ai_estimate", "barcode", "manual"] | None = None

    def __post_init__(self) -> None:
        if self.draft_source is not None:
            return
        if self.photo_estimate_id is not None:
            source: Literal["photo_estimate", "ai_estimate", "barcode", "manual"] = "photo_estimate"
        elif self.estimate is not None:
            source = "ai_estimate"
        elif self.item is not None and self.item.food.barcode:
            source = "barcode"
        else:
            source = "manual"
        object.__setattr__(self, "draft_source", source)


# nnkienn: cho model ước lượng gram, cấm mọi trường calo và macro
class IngredientGuess(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    grams: Annotated[float, Field(gt=0, le=1200, allow_inf_nan=False)]


# nnkienn: giữ lượng có căn cứ nhìn thấy và hai biên theo ảnh
class PhotoIngredient(IngredientGuess):
    min_grams: Annotated[float, Field(gt=0, le=1200, allow_inf_nan=False)]
    max_grams: Annotated[float, Field(gt=0, le=1200, allow_inf_nan=False)]

    # nnkienn: lượng chính phải nằm trong khoảng khai báo
    @model_validator(mode="after")
    def ordered(self) -> Self:
        if not self.min_grams <= self.grams <= self.max_grams:
            raise ValueError("Khoảng gram không hợp lệ.")
        return self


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
        self, name: str, examples: list[dict], model: LLMClient, *,
        backup_embedder: Embedder | None = None,
    ) -> RecipeTrial:
        with attempt("estimate", "dish_analysis_v1", model):
            raw = await model.complete_json(
                DISH_ANALYSIS_V1,
                json.dumps({"dish": name, "examples": examples}, ensure_ascii=False),
                schema=Analysis.model_json_schema(),
            )
            analysis = Analysis.model_validate_json(raw)
        ingredients, labels = await self._resolve_ingredients(
            analysis.ingredients, model, backup_embedder=backup_embedder,
        )
        return checked_trial(name, analysis.dish_class, ingredients, labels)

    # nnkienn: ảnh và chữ cùng tra USDA, cho phép loại toàn bộ ứng viên
    async def _resolve_ingredients(
        self, parts: list[IngredientGuess] | list[PhotoIngredient], model: LLMClient, *,
        backup_embedder: Embedder | None = None,
    ) -> tuple[tuple[Ingredient, ...], dict[str, FoodLabel]]:
        candidates = {}
        for index, part in enumerate(parts):
            key = str(index)
            vector = await self.search.embed_query(
                part.name,
                allow_backup=backup_embedder is not None,
                backup_embedder=backup_embedder,
            )
            rows = await self.store.nearest_usda(vector, self.embedding_model)
            if not rows:
                raise LLMUnavailable
            candidates[key] = {item.fdc_id: item.label for item in rows}
        schema = {
            "type": "object", "additionalProperties": False, "required": list(candidates),
            "properties": {
                key: {"type": ["integer", "null"], "enum": [*items, None]}
                for key, items in candidates.items()
            },
        }
        with attempt("estimate", "dish_usda_match_v2", model):
            raw = await model.complete_json(
                DISH_USDA_MATCH_V2, json.dumps({
                    str(i): {"ingredient": part.name, "options": {
                        fdc_id: label.name for fdc_id, label in candidates[str(i)].items()
                    }}
                    for i, part in enumerate(parts)
                }, ensure_ascii=False), schema=schema,
            )
            choices = TypeAdapter(dict[str, int | None]).validate_json(raw, strict=True)
            if choices.keys() != candidates.keys() or any(
                value not in candidates[key] for key, value in choices.items()
            ):
                raise ValueError("Mã USDA nằm ngoài ứng viên.")
        ingredients = tuple(Ingredient(
            f"usda-{choices[str(i)]}", part.grams, candidates[str(i)][choices[str(i)]].name,
        ) for i, part in enumerate(parts))
        labels = {f"usda-{fdc_id}": candidates[key][fdc_id] for key, fdc_id in choices.items()}
        return ingredients, labels

    # nnkienn: dùng gram từ ảnh, tính hai biên với cùng ánh xạ USDA
    async def from_photo(
        self, name: str, dish_class: Literal["solid", "soup"], parts: list[PhotoIngredient],
        model: LLMClient, *, low_confidence: bool, backup_embedder: Embedder | None = None,
    ) -> FoodLabel | None:
        try:
            async with asyncio.timeout(25):
                for _ in range(2):
                    try:
                        ingredients, labels = await self._resolve_ingredients(
                            parts, model, backup_embedder=backup_embedder,
                        )
                    except ValueError:
                        continue
                    central = checked_trial(name, dish_class, ingredients, labels)
                    bounded = [
                        checked_trial(name, dish_class, tuple(
                            Ingredient(item.food_id, getattr(part, bound), item.name)
                            for item, part in zip(ingredients, parts, strict=True)
                        ), labels).label
                        for bound in ("min_grams", "max_grams")
                    ]
                    return photo_recipe_label(central, *bounded, low_confidence=low_confidence)
        except (LLMUnavailable, TimeoutError, ValueError):
            return None
        return None

    # nnkienn: ba kết quả hợp lý, mỗi lần thử lại một lần khi phân tích hoặc chọn mã sai
    async def analyze(
        self, name: str, dishes: dict[str, Dish], local: LLMClient | None,
        backup: Callable[[], Awaitable[LLMClient | None]] | None = None,
        *, backup_embedder: Callable[[], Awaitable[Embedder | None]] | None = None,
    ) -> DishEstimate | None:
        if self.search.embedder is None or (local is None and backup is None):
            return None
        try:
            async with asyncio.timeout(90):
                active = local or (await backup() if backup else None)
                if active is None:
                    return None
                initial_embedder = (
                    await backup_embedder() if local is None and backup_embedder else None
                )
                nearest = await self.search.nearby_examples(
                    name, set(dishes),
                    allow_backup=initial_embedder is not None,
                    backup_embedder=initial_embedder,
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
                fallback_embedder: Embedder | None = initial_embedder

                # nnkienn: khi nhiều lần đo cùng lỗi, chỉ đọc đồng ý dự phòng một lần
                async def fallback() -> tuple[LLMClient | None, Embedder | None]:
                    nonlocal backup_checked, backup_model, fallback_embedder
                    async with backup_lock:
                        if not backup_checked:
                            try:
                                backup_model = await backup() if backup else None
                                if backup_model is not None and backup_embedder is not None:
                                    fallback_embedder = await backup_embedder()
                            except LLMUnavailable:
                                pass
                            backup_checked = True
                        return backup_model, fallback_embedder

                # nnkienn: mỗi lần đo thử lại một lần và trả trạng thái thất bại riêng
                async def measure(initial: LLMClient) -> RecipeTrial | None:
                    embedder = None if initial is local else initial_embedder
                    try:
                        return await self._trial(
                            name, examples, initial, backup_embedder=embedder,
                        )
                    except LLMUnavailable:
                        if initial is not local:
                            return None
                        retry, embedder = await fallback()
                        if retry is None:
                            return None
                    except ValueError:
                        retry = initial
                    try:
                        return await self._trial(
                            name, examples, retry, backup_embedder=embedder,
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
