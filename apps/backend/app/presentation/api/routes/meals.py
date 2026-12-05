from collections.abc import AsyncIterator
from datetime import date
from typing import Annotated, Literal, Self
from uuid import UUID

from fastapi import APIRouter, Depends, Path, Query, Request, Response
from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)

from app.application.food_tracking_photos import MealPhotoNames, read_photo
from app.application.meals import (
    BarcodePortion,
    CatalogFood,
    CatalogPortion,
    ManualPortion,
    MealService,
    MealSuggestion,
    food_suggestion,
)
from app.application.prompts.food_tracking import MEAL_PHOTO_V1
from app.domain.meals import (
    DailyMeals,
    FoodLabel,
    Meal,
    MealHistoryDay,
    MealMacros,
    MealUnit,
    normalize_barcode,
)
from app.infrastructure.adapters.health.store import SQLHealthStore
from app.infrastructure.adapters.meals.store import SQLMealStore
from app.presentation.api.auth_dependencies import CurrentActor
from app.presentation.api.food_tracking_photos import PHOTO_REQUEST, local_photo

router = APIRouter(tags=["Nhật ký bữa ăn"])
Barcode = Annotated[str, AfterValidator(normalize_barcode)]
Amount = Annotated[float, Field(gt=0, le=3000, allow_inf_nan=False, strict=True)]
MacroAmount = Annotated[float, Field(ge=0, le=3000, allow_inf_nan=False, strict=True)]


# nnkienn: cho nhập từng macro nếu nhãn có số liệu
class ReferenceMacrosInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    protein_g: MacroAmount | None = None
    fat_g: MacroAmount | None = None
    carb_g: MacroAmount | None = None


# nnkienn: nhận kcal ghi trên nhãn theo 100 g, 100 ml hoặc một khẩu phần
class ManualItemInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source: Literal["manual"]
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]
    reference_kcal: Annotated[float, Field(ge=0, le=10000, allow_inf_nan=False, strict=True)]
    unit: MealUnit
    amount: Amount
    reference_macros: ReferenceMacrosInput | None = None

    # nnkienn: giới hạn số gam dinh dưỡng theo nhãn tham chiếu 100 g
    @model_validator(mode="after")
    def validate_reference_mass(self) -> Self:
        if self.unit != "g" or self.reference_macros is None:
            return self
        values = self.reference_macros.model_dump().values()
        if any(value is not None and value > 100 for value in values):
            raise ValueError("Mỗi macro trên nhãn 100 g tối đa 100 g.")
        return self

    # nnkienn: chuyển đơn vị nhãn sang khẩu phần dùng chung với mã vạch
    def portion(self) -> ManualPortion:
        reference_amount = 1 if self.unit == "serving" else 100
        values = self.reference_macros.model_dump() if self.reference_macros is not None else {}
        label = FoodLabel(
            self.name, self.reference_kcal, reference_amount, self.unit,
            macros=MealMacros(**values),
        )
        return ManualPortion(label, self.amount)


# nnkienn: đối chiếu đơn vị đã hiển thị với nhãn lấy lại từ nguồn
class BarcodeItemInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source: Literal["barcode"]
    barcode: Barcode
    unit: MealUnit
    amount: Amount

    # nnkienn: giữ lượng ăn và mã đã chuẩn hóa
    def portion(self) -> BarcodePortion:
        return BarcodePortion(self.barcode, self.unit, self.amount)


# nnkienn: nhận mã món đề xuất và lượng gram đã được người dùng duyệt
class CatalogItemInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source: Literal["catalog"]
    food_id: Annotated[str, StringConstraints(min_length=1, max_length=100)]
    amount: Amount

    # nnkienn: kho backend quyết định nhãn và calo nguồn
    def portion(self) -> CatalogPortion:
        return CatalogPortion(self.food_id, self.amount)


ItemInput = Annotated[
    ManualItemInput | BarcodeItemInput | CatalogItemInput, Field(discriminator="source"),
]


# nnkienn: giới hạn một lần lập nháp để không gửi quá nhiều mã ra nguồn tra cứu
class DraftInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: Annotated[list[ItemInput], Field(min_length=1, max_length=12)]
    day: date | None = None


# nnkienn: giới hạn văn bản từ bàn phím hoặc mic của thiết bị
class MealTextInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=800)]


# nnkienn: chỉ cập nhật lượng theo thứ tự các món đã lưu trong bữa
class MealPortionsInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    amounts: Annotated[list[Amount], Field(min_length=1, max_length=12)]


# nnkienn: tạo service và dùng một kết nối cho quyền hồ sơ cùng nhật ký
async def meal_service(request: Request) -> AsyncIterator[MealService]:
    state = request.app.state
    async with state.session_factory() as session:
        yield MealService(
            SQLMealStore(session), SQLHealthStore(session), state.food_catalog,
            state.auth_limiter.limit_food_lookup, state.foods,
            state.food_search, state.auth_limiter.limit_food_search,
        )


Meals = Annotated[MealService, Depends(meal_service)]


# nnkienn: tìm món xác nhận được theo tên hoặc cách gọi địa phương
@router.get("/foods", operation_id="searchFoods")
async def search_foods(
    actor: CurrentActor, service: Meals,
    q: Annotated[str, Query(min_length=1, max_length=120)],
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[CatalogFood]:
    return await service.find_foods(actor, q, limit, offset)


# nnkienn: xem trước từng món trong câu nhập và số gram nếu người dùng đã nói rõ
@router.post("/meals/recognition", operation_id="recognizeMealText")
async def recognize_meal_text(
    payload: MealTextInput, actor: CurrentActor, service: Meals, response: Response,
) -> tuple[MealSuggestion, ...]:
    response.headers["Cache-Control"] = "no-store"
    return await service.recognize_text(actor, payload.text)


# nnkienn: nhận dạng tên món từ ảnh, để người dùng chọn món và nhập gram trước khi lưu
@router.post("/meals/recognition/photo", operation_id="recognizeMealPhoto",
             openapi_extra=PHOTO_REQUEST)
async def recognize_meal_photo(
    request: Request, actor: CurrentActor, service: Meals, response: Response,
) -> tuple[MealSuggestion, ...]:
    await service.require_recognition(actor)
    vision, image = await local_photo(request, str(actor.profile_id))
    catalog_names = ", ".join(food.label.name for food in service.foods.values())
    result = await read_photo(
        vision, image, MEAL_PHOTO_V1, MealPhotoNames, prompt=f"Kho tham chiếu: {catalog_names}",
    )
    response.headers["Cache-Control"] = "no-store"
    return tuple(food_suggestion(name, service.foods) for name in dict.fromkeys(result.names))


# nnkienn: trả nhãn, đơn vị và nguồn để kiểm lại trước khi lập biên nhận khẩu phần
@router.get("/foods/barcodes/{barcode}", operation_id="getFoodByBarcode")
async def barcode_product(
    barcode: Annotated[Barcode, Path(min_length=8, max_length=14)],
    actor: CurrentActor, service: Meals, response: Response,
) -> FoodLabel:
    response.headers["Cache-Control"] = "no-store"
    return await service.product(actor, barcode)


# nnkienn: hiện thành phần và kcal đợi xác nhận
@router.post("/meals/drafts", status_code=201, operation_id="createMealDraft")
async def draft_meal(
    payload: DraftInput, actor: CurrentActor, service: Meals, response: Response,
) -> Meal:
    response.headers["Cache-Control"] = "no-store"
    return await service.draft(actor, [item.portion() for item in payload.items], payload.day)


# nnkienn: xác nhận idempotent, không nhận lại giá trị calo từ client
@router.put("/meals/{meal_id}/confirmation", operation_id="confirmMeal")
async def confirm_meal(
    meal_id: UUID, actor: CurrentActor, service: Meals, response: Response,
) -> Meal:
    response.headers["Cache-Control"] = "no-store"
    return await service.confirm(actor, meal_id)


# nnkienn: tổng ngày theo múi giờ hồ sơ, phân trang danh sách lịch sử trong ngày
@router.get("/meals/today", operation_id="getTodayMeals")
async def today_meals(
    actor: CurrentActor, service: Meals, response: Response,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> DailyMeals:
    response.headers["Cache-Control"] = "no-store"
    return await service.today(actor, limit, offset)


# nnkienn: đọc lịch sử bữa đã xác nhận theo ngày, trả tổng ngoài giới hạn trang
@router.get("/meals", operation_id="listMealsByDay")
async def list_meals(
    day: date, actor: CurrentActor, service: Meals, response: Response,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> MealHistoryDay:
    response.headers["Cache-Control"] = "no-store"
    return await service.history(actor, day, limit, offset)


# nnkienn: đọc chi tiết bữa đã lưu hoặc bản nháp của chính chủ
@router.get("/meals/{meal_id}", operation_id="getMeal")
async def get_meal(meal_id: UUID, actor: CurrentActor, service: Meals, response: Response) -> Meal:
    response.headers["Cache-Control"] = "no-store"
    return await service.get(actor, meal_id)


# nnkienn: cập nhật lượng thực tế và tính lại theo nhãn có sẵn
@router.put("/meals/{meal_id}/portions", operation_id="updateMealPortions")
async def update_meal_portions(
    meal_id: UUID, payload: MealPortionsInput, actor: CurrentActor,
    service: Meals, response: Response,
) -> Meal:
    response.headers["Cache-Control"] = "no-store"
    return await service.edit_portions(actor, meal_id, payload.amounts)


# nnkienn: cho phép bỏ bản nháp hoặc xóa bữa đã xác nhận
@router.delete("/meals/{meal_id}", status_code=204, operation_id="deleteMeal")
async def delete_meal(meal_id: UUID, actor: CurrentActor, service: Meals) -> None:
    await service.delete(actor, meal_id)
