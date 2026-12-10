from pydantic import TypeAdapter

from app.config import FIXTURE_DIRECTORY
from app.infrastructure.adapters.meals.catalog import DishRecord, build_dishes, load_foods


# nnkienn: đối chiếu một quả trứng 50 g và 5 g dầu với từng cỡ khẩu phần
def test_dish_recipe_uses_usda_ingredients():
    foods = load_foods(FIXTURE_DIRECTORY / "foods.json", FIXTURE_DIRECTORY / "food_portions.json")
    content = (FIXTURE_DIRECTORY / "dishes.json").read_bytes()
    dishes = build_dishes(TypeAdapter(list[DishRecord]).validate_json(content), foods)
    assert len(dishes) == 10
    for dish in dishes.values():
        serving = next(part for part in dish.portions if part.size == "medium")
        assert serving.item.amount == sum(ingredient.grams for ingredient in dish.ingredients)
    small, medium, large = dishes["trung-chien"].portions
    assert [part.item.amount for part in (small, medium, large)] == [41.25, 55, 71.5]
    assert [part.item.calories for part in (small, medium, large)] == [87, 116, 150]
    assert medium.item.macros.protein_g == 6.3
    assert medium.item.macros.fat_g == 9.76
    assert medium.item.macros.carb_g == 0.36
