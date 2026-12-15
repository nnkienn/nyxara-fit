from pydantic import TypeAdapter

from app.application.nutrition.food_search import FoodSearch
from app.application.nutrition.meals import (
    CatalogFood,
    FoodPortion,
    PhotoObservation,
    lexical_dish_keys,
    unique_observations,
)
from app.config import FIXTURE_DIRECTORY
from app.infrastructure.adapters.meals.catalog import DishRecord, build_dishes, load_foods


def plate_search():
    foods = load_foods(FIXTURE_DIRECTORY / "foods.json", FIXTURE_DIRECTORY / "food_portions.json")
    records = TypeAdapter(list[DishRecord]).validate_json(
        (FIXTURE_DIRECTORY / "dishes.json").read_bytes(),
    )
    dishes = build_dishes(records, foods)
    foods = {
        dish.id: CatalogFood(
            dish.id, dish.portions[0].item.food, dish.aliases,
            tuple(FoodPortion(part.unit, part.item.amount, dish.source)
                  for part in dish.portions if part.size == "medium"),
        )
        for dish in dishes.values()
    } | foods
    search = FoodSearch(
        {key: (food.label.name, *food.aliases) for key, food in foods.items()}, None,
    )
    return search, dishes


def observed(name, description="Một phần nhìn rõ"):
    return PhotoObservation(
        name=name, description=description, dish_class="solid", quantity=1, ingredients=[],
    )


# nnkienn: một đĩa bị model nhắc năm lần vẫn là một món
def test_repeated_plate_observation_collapses():
    item = observed("bánh mì", "bánh mì nướng có nhân")
    assert unique_observations([item, item, item]) == [item]
    assert len(unique_observations([item, observed("trứng chiên")])) == 2


# nnkienn: tên bánh mì không được kéo phở hay bún bò vào danh sách chọn
def test_photo_candidates_follow_the_dish_name():
    search, dishes = plate_search()
    banh_mi = lexical_dish_keys(search, dishes, ("bánh mì", "bánh mì nướng có nhân trên đĩa"))
    assert banh_mi == ("banh-mi-thit",)
    assert lexical_dish_keys(search, dishes, ("cơm tấm sườn", "đĩa cơm sườn trứng")) == (
        "com-tam-suon",
    )
    egg = lexical_dish_keys(search, dishes, ("trứng chiên", "Một phần nhìn rõ"))
    assert egg == ("trung-chien",)
