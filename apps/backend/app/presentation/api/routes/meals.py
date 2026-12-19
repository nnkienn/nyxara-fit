from dataclasses import replace
from datetime import date
from functools import partial
from typing import Annotated, Literal, Self
from uuid import UUID, uuid4

from fastapi import APIRouter, Path, Query, Request, Response
from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StrictBool,
    StringConstraints,
    model_validator,
)

from app.application.billing import reserve_ai
from app.application.health.profile import photo_write
from app.application.nutrition.estimates import NutritionQuote
from app.application.nutrition.food_tracking_photos import LabelPhotoReading, read_label_photo
from app.application.nutrition.meals import (
    BarcodePortion,
    CatalogFood,
    CatalogPortion,
    DishSelection,
    EstimatePortion,
    ManualPortion,
    MealLog,
    MealSuggestion,
    PhotoRecognition,
)
from app.application.nutrition.recipes import (
    PersonalRecipe,
    RecipeFromMeal,
    RecipeIngredient,
    RecipeInput,
    RecipeSelection,
)
from app.domain.nutrition.dishes import Dish, DishCatalogExport
from app.domain.nutrition.meal_rescue import MealRescue, RescuePreference
from app.domain.nutrition.meals import (
    DailyMeals,
    FoodLabel,
    Meal,
    MealHistoryDay,
    MealMacros,
    MealsWithoutTarget,
    MealType,
    MealUnit,
    MealWarning,
    meal_item,
    normalize_barcode,
)
from app.presentation.api.auth_dependencies import Auth, CurrentActor
from app.presentation.api.dependencies import BackupAI, Meals
from app.presentation.api.photo_upload import (
    PHOTO_REQUEST,
    read_photo_upload,
    resolve_vision,
    select_vision,
)

router = APIRouter(tags=["Nhật ký bữa ăn"])
Barcode = Annotated[str, AfterValidator(normalize_barcode)]
Amount = Annotated[float, Field(gt=0, le=3000, allow_inf_nan=False, strict=True)]
MacroAmount = Annotated[float, Field(ge=0, le=3000, allow_inf_nan=False, strict=True)]


# nnkienn: hợp đồng phản hồi 409 khi lượng ăn hoặc calo vượt ngưỡng cần xác nhận
class MealConfirmationResponse(BaseModel):
    detail: str
    code: Literal["meal_confirmation_required"]
    warnings: tuple[MealWarning, ...]


MEAL_CONFIRMATION_RESPONSES = {
    409: {
        "model": MealConfirmationResponse,
        "description": "Khẩu phần hoặc tổng calo vượt ngưỡng thường gặp, cần người dùng xác nhận.",
    },
}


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
    barcode: str | None = None
    upc_e: StrictBool = False
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]
    reference_kcal: Annotated[float, Field(ge=0, le=10000, allow_inf_nan=False, strict=True)]
    unit: MealUnit
    amount: Amount
    reference_macros: ReferenceMacrosInput | None = None

    # nnkienn: giữ mã hợp lệ khi nhập nhãn sản phẩm chưa có trên Open Food Facts
    @model_validator(mode="after")
    def validate_barcode(self) -> Self:
        if self.barcode is not None:
            self.barcode = normalize_barcode(self.barcode, upc_e=self.upc_e)
        return self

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
            barcode=self.barcode, macros=MealMacros(**values), nutrition_source="manual",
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
    quantity: Annotated[float, Field(gt=0, le=100, allow_inf_nan=False)] | None = None
    unit: Annotated[str, StringConstraints(min_length=1, max_length=20)] | None = None

    # nnkienn: kho backend quyết định nhãn và calo nguồn; số lượng/đơn vị để nhớ khẩu phần riêng
    def portion(self) -> CatalogPortion:
        return CatalogPortion(self.food_id, self.amount, self.quantity, self.unit)


# nnkienn: ghi món theo mã, cỡ và tùy chọn để backend tự quy gram
class DishItemInput(DishSelection):
    source: Literal["dish"]

    # nnkienn: bỏ trường phân loại HTTP khi chuyển vào use case
    def portion(self) -> DishSelection:
        return DishSelection.model_validate(self.model_dump(exclude={"source"}))


# nnkienn: gửi mã ước tính từ bản xem trước và lượng người dùng xác nhận
class EstimateItemInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source: Literal["ai_estimate"]
    estimate_id: UUID
    amount: Amount

    # nnkienn: backend tra lại nhãn gốc trước khi lưu
    def portion(self) -> EstimatePortion:
        return EstimatePortion(self.estimate_id, self.amount)


# nnkienn: tham chiếu nhãn ảnh có hạn dùng và thuộc chính hồ sơ đăng nhập
class PhotoEstimateItemInput(EstimateItemInput):
    source: Literal["photo_estimate"]

    # nnkienn: dùng nhãn ảnh riêng, không tạo lượt duyệt món
    def portion(self) -> EstimatePortion:
        return EstimatePortion(self.estimate_id, self.amount, from_photo=True)


ItemInput = Annotated[
    ManualItemInput | BarcodeItemInput | CatalogItemInput | DishItemInput | EstimateItemInput
    | PhotoEstimateItemInput | RecipeSelection,
    Field(discriminator="source"),
]


# nnkienn: giới hạn một lần lập nháp, loại bữa để trống thì bữa thuộc nhóm chưa phân loại
class DraftInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: Annotated[list[ItemInput], Field(min_length=1, max_length=12)]
    photo_review_id: UUID | None = None
    share_corrections: StrictBool = False
    photo_item_ids: Annotated[list[UUID], Field(max_length=5)] = []
    client_id: UUID | None = None
    confirm_unusual: StrictBool = False
    day: date | None = None
    meal_type: MealType | None = None


# nnkienn: giới hạn văn bản từ bàn phím hoặc mic của thiết bị, ngày và loại bữa đang chọn
class MealTextInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=800)]
    day: date | None = None
    meal_type: MealType | None = None


# nnkienn: chỉ cập nhật lượng theo thứ tự các món đã lưu trong bữa
class MealPortionsInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    amounts: Annotated[list[Amount], Field(min_length=1, max_length=12)]
    confirm_unusual: StrictBool = False


# nnkienn: tìm món xác nhận được theo tên hoặc cách gọi địa phương
@router.get("/foods", operation_id="searchFoods")
async def search_foods(
    actor: CurrentActor, service: Meals, response: Response,
    q: Annotated[str, Query(min_length=1, max_length=120)],
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[CatalogFood | PersonalRecipe]:
    response.headers["Cache-Control"] = "no-store"
    return await service.find_foods(actor, q, limit, offset)


# nnkienn: tìm món Việt theo tên có hoặc không dấu
@router.get("/dishes", operation_id="searchDishes")
async def search_dishes(
    actor: CurrentActor, service: Meals, response: Response,
    q: Annotated[str, Query(min_length=1, max_length=120)],
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[Dish | PersonalRecipe]:
    response.headers["Cache-Control"] = "no-store"
    return await service.find_dishes(actor, q, limit, offset)


# nnkienn: tải kho và các cỡ đã tính về thiết bị để xem khi mất mạng
@router.get("/dishes/catalog", operation_id="exportDishCatalog")
async def export_dish_catalog(
    actor: CurrentActor, service: Meals, response: Response,
) -> DishCatalogExport:
    response.headers["Cache-Control"] = "no-cache"
    return service.offline_catalog(actor)


# nnkienn: xem khẩu phần, bước nấu và nguồn của món Việt
@router.get("/dishes/{dish_id}", operation_id="getDish")
async def get_dish(
    actor: CurrentActor, service: Meals, dish_id: str,
    option: Annotated[list[str] | None, Query(max_length=10)] = None,
) -> Dish:
    return service.dish(actor, dish_id, tuple(option or ()))


# nnkienn: yêu cầu tra một tên món, mã vạch và lượng ăn nếu đã biết
class MealQuoteInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    barcode: Barcode | None = None
    amount: Amount | None = None


# nnkienn: nhận mã quan sát ảnh, không dùng tên do thiết bị gửi để phân tích
class PhotoQuoteInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    photo_review_id: UUID
    photo_item_id: UUID
    amount: Amount | None = None


# nnkienn: xem trước nguồn số và sai số của món lạ, không tự lưu
@router.post("/meals/estimate", operation_id="estimateMeal")
async def estimate_meal(
    payload: MealQuoteInput | PhotoQuoteInput, auth: Auth, actor: CurrentActor, service: Meals,
    backup: BackupAI,
    request: Request, response: Response,
) -> NutritionQuote:
    response.headers["Cache-Control"] = "no-store"
    if isinstance(payload, PhotoQuoteInput):
        await service.require_recognition(actor)
        state = request.app.state
        part = await state.photo_cache.photo_dish(
            actor.profile_id, payload.photo_review_id, payload.photo_item_id,
        )

        # nnkienn: chỉ giữ lượt ước tính khi có nguyên liệu và chưa có kết quả trong cache
        async def estimate():
            vision = await resolve_vision(request, actor, backup)
            if part.observation.ingredients and vision is not None:
                await reserve_ai(auth.store, auth.limiter, actor, "estimates")
            return await service.quote_photo(actor, part, vision)

        label = await state.photo_cache.estimate_photo(
            actor.profile_id, part.id, estimate, photo_write(service.health, actor.profile_id),
        )
        if label is None:
            return NutritionQuote("manual", message="Ảnh chưa đủ dữ liệu. Bạn nhập tay nhé.")
        amount = service.photo_estimate_amount(part, label, payload.amount)
        return NutritionQuote("review", meal_item(label, amount), photo_estimate_id=part.id)
    return await service.quote(
        actor, payload.name, payload.barcode, payload.amount, request.app.state.llm, backup,
        partial(reserve_ai, auth.store, auth.limiter, actor, "estimates"),
    )


# nnkienn: "trưa nay ăn 1 chén cơm" → trả khẩu phần xem trước để xác nhận
@router.post("/meals/log", operation_id="logMealText")
async def log_meal_text(
    payload: MealTextInput, actor: CurrentActor, service: Meals, backup: BackupAI,
    request: Request, response: Response,
) -> MealLog:
    response.headers["Cache-Control"] = "no-store"
    return await service.log(actor, payload.text, request.app.state.llm, backup,
                             payload.day, payload.meal_type)


# nnkienn: ảnh bữa ăn → xem trước để chọn món/cỡ; ảnh đã bỏ metadata và thu nhỏ trước khi tới model
@router.post("/meals/log/photo", operation_id="logMealPhoto", openapi_extra=PHOTO_REQUEST)
async def log_meal_photo(
    auth: Auth, request: Request, actor: CurrentActor, service: Meals,
    backup: BackupAI, response: Response,
    day: date | None = None, meal_type: MealType | None = None,
) -> MealLog:
    await service.require_recognition(actor)
    vision = await select_vision(request, actor, backup)
    image = await read_photo_upload(request, actor, auth, reserve=False)
    response.headers["Cache-Control"] = "no-store"
    state = request.app.state

    # nnkienn: thu lượt ảnh chỉ sau kiểm file và khi thật sự cần gọi model
    async def recognize() -> PhotoRecognition:
        await reserve_ai(auth.store, auth.limiter, actor, "photos", daily_only=True)
        return await service.recognize_photo(actor, image, vision)

    settings = state.settings
    vision_model = getattr(vision, "model", "") or settings.llm_vision_model
    kind = ":".join(("meal-v4", service.dish_catalog.version, vision_model,
                     settings.food_embedding_model))
    result = await state.photo_cache.recognize(
        actor.profile_id, kind, image, PhotoRecognition, recognize,
        photo_write(service.health, actor.profile_id),
    )
    preview = await service.preview_photo(actor, result)
    review_id = None
    if preview.suggestions:
        review_id = uuid4()
        async with photo_write(service.health, actor.profile_id):
            await state.photo_cache.remember_photo(actor.profile_id, review_id, result)
    return replace(preview, day=day, meal_type=meal_type, photo_review_id=review_id)


# nnkienn: đổi cỡ, tùy chọn hoặc gram từ chính món trong ảnh
class PhotoPortionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    photo_review_id: UUID
    photo_item_id: UUID
    selection: DishSelection


# nnkienn: trả lại số từ công thức kho trước khi khách xác nhận lưu
@router.post("/meals/log/photo/portion", operation_id="previewMealPhotoPortion")
async def preview_photo_portion(
    payload: PhotoPortionInput, actor: CurrentActor, service: Meals,
    request: Request, response: Response,
) -> MealSuggestion:
    await service.require_recognition(actor)
    part = await request.app.state.photo_cache.photo_dish(
        actor.profile_id, payload.photo_review_id, payload.photo_item_id,
    )
    response.headers["Cache-Control"] = "no-store"
    return await service.revise_photo(actor, part, payload.selection)


# nnkienn: ngày và loại bữa do người dùng chọn qua bản xem trước
class RepeatMealInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    client_id: UUID | None = None
    confirm_unusual: StrictBool = False
    confirm: StrictBool = False

    day: date | None = None
    meal_type: MealType | None = None


# nnkienn: gửi lựa chọn món/cỡ qua luồng ghi bữa hiện có
class MealSelectionInput(RepeatMealInput):
    photo_review_id: UUID | None = None
    share_corrections: StrictBool = False
    photo_item_ids: Annotated[list[UUID], Field(max_length=5)] = []
    items: Annotated[list[DishSelection | ItemInput], Field(min_length=1, max_length=12)]


# nnkienn: chỉ lưu món sau khi người dùng chọn mã và cỡ
@router.post("/meals/log/selection", operation_id="logMealSelection",
             responses=MEAL_CONFIRMATION_RESPONSES)
async def log_meal_selection(
    payload: MealSelectionInput, actor: CurrentActor, service: Meals, response: Response,
) -> MealLog:
    response.headers["Cache-Control"] = "no-store"
    portions = [
        item if type(item) in (DishSelection, RecipeSelection) else item.portion()
        for item in payload.items
    ]
    return await service.log_mentions(
        actor, day=payload.day, meal_type=payload.meal_type,
        client_id=payload.client_id, selected=portions, confirm_unusual=payload.confirm_unusual,
        photo_review_id=payload.photo_review_id,
        shared_items=payload.photo_item_ids if payload.share_corrections else None,
    )


# nnkienn: lấy lại khẩu phần bữa đã ghi của chính hồ sơ làm bản nháp hoặc xác nhận ngay
@router.post("/meals/{meal_id}/repeat", status_code=201, operation_id="repeatMeal",
             responses=MEAL_CONFIRMATION_RESPONSES)
async def repeat_meal(
    meal_id: UUID, payload: RepeatMealInput, actor: CurrentActor,
    service: Meals, response: Response,
) -> Meal:
    response.headers["Cache-Control"] = "no-store"
    return await service.repeat(
        actor, meal_id, payload.day, payload.meal_type, payload.client_id,
        confirm_unusual=payload.confirm_unusual, confirm=payload.confirm,
    )


# nnkienn: đọc nhãn để người dùng sửa trước khi gửi bản nháp
@router.post("/foods/labels/photo", operation_id="readFoodLabelPhoto", openapi_extra=PHOTO_REQUEST)
async def food_label_photo(
    auth: Auth, request: Request, actor: CurrentActor, service: Meals,
    backup: BackupAI, response: Response,
) -> LabelPhotoReading:
    await service.require_recognition(actor)
    vision = await select_vision(request, actor, backup)
    image = await read_photo_upload(request, actor, auth, reserve=False)
    response.headers["Cache-Control"] = "no-store"

    # nnkienn: chỉ tính lượt ngày khi chưa có kết quả cho ảnh của hồ sơ này
    async def read_label() -> LabelPhotoReading:
        await reserve_ai(auth.store, auth.limiter, actor, "photos", daily_only=True)
        return await read_label_photo(vision, image)

    return await request.app.state.photo_cache.recognize(
        actor.profile_id, "label-v1", image, LabelPhotoReading, read_label,
        photo_write(service.health, actor.profile_id),
    )


# nnkienn: trả nhãn, đơn vị và nguồn để kiểm lại trước khi lập biên nhận khẩu phần
@router.get("/foods/barcodes/{barcode}", operation_id="getFoodByBarcode")
async def barcode_product(
    barcode: Annotated[str, Path(min_length=8, max_length=14)],
    actor: CurrentActor, service: Meals, response: Response, upc_e: bool = False,
) -> FoodLabel:
    response.headers["Cache-Control"] = "no-store"
    return await service.product(actor, barcode, upc_e=upc_e)


# nnkienn: hiện thành phần và kcal đợi xác nhận
@router.post("/meals/drafts", status_code=201, operation_id="createMealDraft",
             responses=MEAL_CONFIRMATION_RESPONSES)
async def draft_meal(
    payload: DraftInput, actor: CurrentActor, service: Meals, response: Response,
) -> Meal:
    response.headers["Cache-Control"] = "no-store"
    return await service.draft(
        actor, [item if isinstance(item, RecipeSelection) else item.portion()
                for item in payload.items], payload.day, payload.meal_type,
        client_id=payload.client_id, confirm_unusual=payload.confirm_unusual,
        photo_review_id=payload.photo_review_id,
        shared_items=payload.photo_item_ids if payload.share_corrections else None,
    )


# nnkienn: xác nhận idempotent, không nhận lại giá trị calo từ client
@router.put("/meals/{meal_id}/confirmation", operation_id="confirmMeal",
            responses=MEAL_CONFIRMATION_RESPONSES)
async def confirm_meal(
    meal_id: UUID, actor: CurrentActor, service: Meals, response: Response,
    confirm_unusual: bool = False,
) -> Meal:
    response.headers["Cache-Control"] = "no-store"
    return await service.confirm(actor, meal_id, confirm_unusual=confirm_unusual)


# nnkienn: tổng ngày theo múi giờ hồ sơ, phân trang danh sách lịch sử trong ngày
@router.get("/meals/today", operation_id="getTodayMeals")
async def today_meals(
    actor: CurrentActor, service: Meals, response: Response,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> DailyMeals | MealsWithoutTarget:
    response.headers["Cache-Control"] = "no-store"
    return await service.today(actor, limit, offset)


# nnkienn: gợi ý món vừa phần calo còn lại hôm nay, đặt trước route theo mã bữa
@router.get("/meals/rescue", operation_id="getMealRescue")
async def meal_rescue(
    actor: CurrentActor, service: Meals, response: Response,
) -> MealRescue:
    response.headers["Cache-Control"] = "no-store"
    return await service.rescue(actor)


# nnkienn: giữ tùy chọn bật/tắt theo hồ sơ
class RescuePreferenceInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    enabled: bool


# nnkienn: ẩn thẻ đến hết hôm nay theo giờ hồ sơ
@router.post("/meals/rescue/dismiss", operation_id="dismissMealRescue")
async def dismiss_meal_rescue(
    actor: CurrentActor, service: Meals, response: Response,
) -> RescuePreference:
    response.headers["Cache-Control"] = "no-store"
    return await service.update_rescue(actor, None)


# nnkienn: thay đổi cài đặt gợi ý lâu dài
@router.put("/meals/rescue/preferences", operation_id="updateMealRescuePreference")
async def update_meal_rescue_preference(
    payload: RescuePreferenceInput, actor: CurrentActor, service: Meals, response: Response,
) -> RescuePreference:
    response.headers["Cache-Control"] = "no-store"
    return await service.update_rescue(actor, payload.enabled)


# nnkienn: đọc lịch sử bữa đã xác nhận theo ngày, trả tổng ngoài giới hạn trang
@router.get("/meals", operation_id="listMealsByDay")
async def list_meals(
    day: date, actor: CurrentActor, service: Meals, response: Response,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> MealHistoryDay:
    response.headers["Cache-Control"] = "no-store"
    return await service.history(actor, day, limit, offset)


# nnkienn: danh sách bữa yêu thích để ăn lại
@router.get("/meals/favorites", operation_id="listFavoriteMeals")
async def list_favorite_meals(
    actor: CurrentActor, service: Meals, response: Response,
) -> list[Meal]:
    response.headers["Cache-Control"] = "no-store"
    return list(await service.favorites(actor))


# nnkienn: thêm bữa vào món hay ăn
@router.put("/meals/{meal_id}/favorite", status_code=204, operation_id="addFavoriteMeal")
async def add_favorite_meal(meal_id: UUID, actor: CurrentActor, service: Meals) -> None:
    await service.set_favorite(actor, meal_id, True)


# nnkienn: bỏ đánh dấu bữa
@router.delete("/meals/{meal_id}/favorite", status_code=204, operation_id="removeFavoriteMeal")
async def remove_favorite_meal(meal_id: UUID, actor: CurrentActor, service: Meals) -> None:
    await service.set_favorite(actor, meal_id, False)


# nnkienn: bữa quen gần đây, khác nhau về món hoặc lượng, để ghi lại bằng một lần bấm
@router.get("/meals/recent", operation_id="listRecentMeals")
async def list_recent_meals(
    actor: CurrentActor, service: Meals, response: Response,
    limit: Annotated[int, Query(ge=1, le=10)] = 5,
) -> list[Meal]:
    response.headers["Cache-Control"] = "no-store"
    return list(await service.recent(actor, limit))


# nnkienn: đọc chi tiết bữa đã lưu hoặc bản nháp của chính chủ
@router.get("/meals/{meal_id}", operation_id="getMeal")
async def get_meal(meal_id: UUID, actor: CurrentActor, service: Meals, response: Response) -> Meal:
    response.headers["Cache-Control"] = "no-store"
    return await service.get(actor, meal_id)


# nnkienn: cập nhật lượng thực tế và tính lại theo nhãn có sẵn
@router.put("/meals/{meal_id}/portions", operation_id="updateMealPortions",
            responses=MEAL_CONFIRMATION_RESPONSES)
async def update_meal_portions(
    meal_id: UUID, payload: MealPortionsInput, actor: CurrentActor,
    service: Meals, response: Response,
) -> Meal:
    response.headers["Cache-Control"] = "no-store"
    return await service.edit_portions(
        actor, meal_id, payload.amounts, confirm_unusual=payload.confirm_unusual,
    )


# nnkienn: cho phép bỏ bản nháp hoặc xóa bữa đã xác nhận
@router.delete("/meals/{meal_id}", status_code=204, operation_id="deleteMeal")
async def delete_meal(meal_id: UUID, actor: CurrentActor, service: Meals) -> None:
    await service.delete(actor, meal_id)


# nnkienn: danh sách món nhà của phiên đang dùng
@router.get("/recipes", operation_id="listPersonalRecipes")
async def list_recipes(
    actor: CurrentActor, service: Meals, response: Response,
) -> list[PersonalRecipe]:
    response.headers["Cache-Control"] = "no-store"
    return await service.recipes(actor)


# nnkienn: tìm trong kho và nhãn theo gram đã nhập
@router.get("/recipes/ingredients", operation_id="searchRecipeIngredients")
async def search_ingredients(
    actor: CurrentActor, service: Meals, response: Response,
    q: Annotated[str, Query(min_length=1, max_length=120)],
) -> list[RecipeIngredient]:
    response.headers["Cache-Control"] = "no-store"
    return await service.ingredients(actor, q)


# nnkienn: tạo từ nguyên liệu hoặc sao chép một bữa đã xác nhận
@router.post("/recipes", status_code=201, operation_id="createPersonalRecipe")
async def create_recipe(
    payload: RecipeInput | RecipeFromMeal, actor: CurrentActor, service: Meals, response: Response,
) -> PersonalRecipe:
    response.headers["Cache-Control"] = "no-store"
    return await service.save_recipe(actor, payload)


# nnkienn: thay đổi tên, số phần và nguyên liệu
@router.put("/recipes/{recipe_id}", operation_id="updatePersonalRecipe")
async def update_recipe(
    recipe_id: UUID, payload: RecipeInput, actor: CurrentActor, service: Meals, response: Response,
) -> PersonalRecipe:
    response.headers["Cache-Control"] = "no-store"
    return await service.save_recipe(actor, payload, recipe_id)


# nnkienn: xoá món của chính hồ sơ
@router.delete("/recipes/{recipe_id}", status_code=204, operation_id="deletePersonalRecipe")
async def delete_recipe(recipe_id: UUID, actor: CurrentActor, service: Meals) -> None:
    await service.delete_recipe(actor, recipe_id)
