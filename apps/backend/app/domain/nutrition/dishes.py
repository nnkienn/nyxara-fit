from dataclasses import dataclass
from decimal import Decimal
from typing import Literal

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


# nnkienn: gói tải xuống có phiên bản nội dung và mọi khẩu phần đã tính
@dataclass(frozen=True)
class DishCatalogExport:
    version: str
    dishes: tuple[Dish, ...]


# nnkienn: cộng dinh dưỡng theo gram nguyên liệu, chỉ làm tròn khi tính khẩu phần
def recipe_label(
    name: str, ingredients: tuple[Ingredient, ...], foods: dict[str, FoodLabel],
) -> FoodLabel:
    kcal = protein = fat = carb = weight = Decimal(0)
    for ingredient in ingredients:
        label = foods[ingredient.food_id]
        grams = Decimal(str(ingredient.grams))
        factor = grams / Decimal(str(label.reference_amount))
        weight += grams
        kcal += factor * Decimal(str(label.kcal))
        protein += factor * Decimal(str(label.macros.protein_g))
        fat += factor * Decimal(str(label.macros.fat_g))
        carb += factor * Decimal(str(label.macros.carb_g))
    if weight <= 0 or min(kcal, protein, fat, carb) < 0:
        raise ValueError("Công thức có khối lượng hoặc thành phần dinh dưỡng sai.")
    return FoodLabel(name, float(kcal), float(weight), "g",
                     macros=MealMacros(float(protein), float(fat), float(carb)),
                     nutrition_source="dish_catalog")


# nnkienn: dùng chung phép tính khẩu phần cho kho, ghi bữa và gợi ý gần bữa
def dish_serving(
    label: FoodLabel, unit: str, grams: float | Decimal, size: DishSize,
) -> DishServing:
    amount = round_half_up(Decimal(str(grams)) * SIZE_FACTORS[size], 2)
    return DishServing(unit, size, meal_item(label, amount))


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
