from dataclasses import dataclass
from decimal import Decimal
from typing import Literal
from uuid import UUID

from app.domain.numbers import round_half_up
from app.domain.nutrition.meals import FoodLabel, MealItem, MealMacros, meal_item

DishSize = Literal["small", "medium", "large"]
SIZE_FACTORS: dict[DishSize, Decimal] = {
    "small": Decimal("0.75"), "medium": Decimal(1), "large": Decimal("1.3"),
}


# nnkienn: gram nguyên liệu trong công thức chuẩn hoặc số gram thay đổi
@dataclass(frozen=True)
class Ingredient:
    food_id: str
    grams: float
    name: str | None = None


# nnkienn: một cách chế biến hoặc món ăn kèm thay đổi công thức chuẩn
@dataclass(frozen=True)
class DishOption:
    id: str
    name_vi: str
    ingredients: tuple[Ingredient, ...]


# nnkienn: khẩu phần quen thuộc đã tính theo từng cỡ
@dataclass(frozen=True)
class DishServing:
    unit: str
    size: DishSize
    item: MealItem
    is_default: bool = False


# nnkienn: công thức dự án biên tập cùng nguyên liệu, khẩu phần và nguồn
@dataclass(frozen=True)
class Dish:
    id: str
    name_vi: str
    aliases: tuple[str, ...]
    ingredients: tuple[Ingredient, ...]
    portions: tuple[DishServing, ...]
    options: tuple[DishOption, ...]
    suggestible: bool
    steps: tuple[str, ...]
    source: str
    default_portion_index: int = 0

    def __post_init__(self) -> None:
        if not self.portions:
            return
        idx = next((i for i, p in enumerate(self.portions) if p.is_default), None)
        if idx is None:
            idx = next((i for i, p in enumerate(self.portions) if p.size == "medium"), 0)
        object.__setattr__(self, "default_portion_index", idx)


# nnkienn: gói tải xuống có phiên bản nội dung và mọi khẩu phần đã tính
@dataclass(frozen=True)
class DishCatalogExport:
    version: str
    dishes: tuple[Dish, ...]


# nnkienn: cộng dinh dưỡng theo gram nguyên liệu, chỉ làm tròn khi tính khẩu phần
def recipe_label(
    name: str, ingredients: tuple[Ingredient, ...], foods: dict[str, FoodLabel],
    *, servings: int | None = None, recipe_id: UUID | None = None,
) -> FoodLabel:
    kcal = weight = Decimal(0)
    totals: list[Decimal | None] = [Decimal(0)] * 3
    for ingredient in ingredients:
        label = foods[ingredient.food_id]
        amount = Decimal(str(ingredient.grams))
        factor = amount / Decimal(str(label.reference_amount))
        if label.unit == "g":
            weight += amount
        kcal += factor * Decimal(str(label.kcal))
        macros = label.macros
        for index, value in enumerate((macros.protein_g, macros.fat_g, macros.carb_g)):
            total = totals[index]
            totals[index] = (total + factor * Decimal(str(value))
                             if value is not None and total is not None else None)
    reference = servings if servings is not None else float(weight)
    if reference <= 0 or kcal < 0 or any(v < 0 for v in totals if v is not None):
        raise ValueError("Công thức có khối lượng hoặc thành phần dinh dưỡng sai.")
    return FoodLabel(
        name, float(kcal), reference, "serving" if servings else "g",
        macros=MealMacros(*(float(v) if v is not None else None for v in totals)),
        nutrition_source="manual" if servings else "dish_catalog", recipe_id=recipe_id,
    )


# nnkienn: dùng chung phép tính khẩu phần cho kho, ghi bữa và gợi ý gần bữa
def dish_serving(
    label: FoodLabel, unit: str, grams: float | Decimal, size: DishSize,
) -> DishServing:
    amount = round_half_up(Decimal(str(grams)) * SIZE_FACTORS[size], 2)
    return DishServing(unit, size, meal_item(label, amount), is_default=(size == "medium"))


# nnkienn: cộng thay đổi do cách nấu và ăn kèm, kiểm số gram từng nguyên liệu
def apply_dish_options(
    ingredients: tuple[Ingredient, ...], options: tuple[DishOption, ...],
) -> tuple[Ingredient, ...]:
    amounts: dict[str, Decimal] = {}
    for ingredient in (*ingredients, *(part for option in options for part in option.ingredients)):
        amounts[ingredient.food_id] = amounts.get(ingredient.food_id, Decimal(0)) + Decimal(
            str(ingredient.grams),
        )
    if any(grams < 0 for grams in amounts.values()):
        raise ValueError("Tuỳ chọn làm lượng nguyên liệu nhỏ hơn 0.")
    return tuple(Ingredient(key, float(grams)) for key, grams in amounts.items() if grams)
