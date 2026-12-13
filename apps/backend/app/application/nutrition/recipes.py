from dataclasses import dataclass, field
from typing import Annotated, Literal, Protocol
from uuid import UUID, uuid4

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.domain.nutrition.dishes import Ingredient, recipe_label
from app.domain.nutrition.meals import FoodLabel, MealItem, meal_item


# nnkienn: tham chiếu nguyên liệu kho
class CatalogRef(BaseModel):
    model_config = ConfigDict(extra="forbid")
    food_id: Annotated[str, StringConstraints(min_length=1, max_length=100)]


# nnkienn: chỉ nhận vị trí nhãn trong bữa đã xác nhận
class LabelRef(BaseModel):
    model_config = ConfigDict(extra="forbid")
    meal_id: UUID
    position: Annotated[int, Field(ge=0, le=11, strict=True)]


# nnkienn: giữ nhãn cũ khi sửa công thức, kể cả khi đã xoá bữa gốc
class SavedRef(BaseModel):
    model_config = ConfigDict(extra="forbid")
    saved_id: UUID


# nnkienn: lượng theo đơn vị của nhãn do backend trả
class RecipePart(BaseModel):
    model_config = ConfigDict(extra="forbid")
    ref: CatalogRef | LabelRef | SavedRef
    amount: Annotated[float, Field(gt=0, le=3000, strict=True, allow_inf_nan=False)]


# nnkienn: tên và số phần của cả nồi
class RecipeName(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
    servings: Annotated[int, Field(ge=1, le=20, strict=True)]


# nnkienn: tạo hoặc thay toàn bộ nguyên liệu của món nhà
class RecipeInput(RecipeName):
    items: Annotated[list[RecipePart], Field(min_length=1, max_length=30)]


# nnkienn: lấy thành phần từ bữa theo mã
class RecipeFromMeal(RecipeName):
    meal_id: UUID


# nnkienn: chọn món nhà trong cùng danh sách ghi bữa
class RecipeSelection(BaseModel):
    model_config = ConfigDict(extra="forbid")
    source: Literal["recipe"]
    recipe_id: UUID
    quantity: Annotated[float, Field(gt=0, le=20, allow_inf_nan=False, strict=True)]


# nnkienn: kết quả tìm nguyên liệu và dòng đã lưu
@dataclass(frozen=True)
class RecipeIngredient:
    ref: CatalogRef | LabelRef | SavedRef
    label: FoodLabel
    amount: float


# nnkienn: nhãn nguyên liệu chụp tại thời điểm lưu
@dataclass(frozen=True)
class RecipeLine:
    food_id: str | None
    label: FoodLabel
    amount: float
    item_id: UUID = field(default_factory=uuid4)


# nnkienn: trả cả thành phần và dinh dưỡng một phần
@dataclass(frozen=True)
class PersonalRecipe:
    id: UUID
    name: str
    servings: int
    items: tuple[RecipeIngredient, ...]
    serving: MealItem


# nnkienn: dùng mã dòng riêng để hai nhãn cùng tên không ghi đè nhau
@dataclass(frozen=True)
class Recipe:
    id: UUID
    name: str
    servings: int
    items: tuple[RecipeLine, ...]

    # nnkienn: giữ nguyên số chưa làm tròn của cả nồi đến khi tính lượng ăn
    def portion(self, quantity: float) -> MealItem:
        label = recipe_label(
            self.name, tuple(Ingredient(str(i), row.amount) for i, row in enumerate(self.items)),
            {str(i): row.label for i, row in enumerate(self.items)},
            servings=self.servings, recipe_id=self.id,
        )
        return meal_item(label, quantity, standard_amount=1)

    # nnkienn: cho phép thay lượng của từng dòng theo mã nguyên liệu ổn định
    def detail(self) -> PersonalRecipe:
        return PersonalRecipe(self.id, self.name, self.servings, tuple(
            RecipeIngredient(SavedRef(saved_id=row.item_id), row.label, row.amount)
            for row in self.items
        ), self.portion(1))


# nnkienn: hợp đồng kho công thức riêng dùng chung giao dịch ghi bữa
class RecipeStore(Protocol):
    # nnkienn: đọc danh sách hoặc lọc theo mã trong hồ sơ
    async def recipes(
        self, profile_id: UUID, ids: set[UUID] | None = None,
    ) -> list[Recipe]: ...

    # nnkienn: tìm nhãn nhập tay đã xác nhận
    async def labels(self, profile_id: UUID) -> list[RecipeIngredient]: ...

    # nnkienn: lưu cả nồi và các dòng trong cùng giao dịch
    async def save_recipe(self, profile_id: UUID, recipe: Recipe, editing: bool) -> None: ...

    # nnkienn: xoá công thức chính chủ
    async def delete_recipe(self, profile_id: UUID, recipe_id: UUID) -> None: ...
