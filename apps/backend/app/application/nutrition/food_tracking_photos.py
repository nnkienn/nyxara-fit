import asyncio
from typing import Annotated, Self, TypeVar

from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from app.application.ai_calls import attempt
from app.application.prompts.food_tracking import LABEL_PHOTO_V1
from app.domain.errors import PhotoUnavailable
from app.domain.nutrition.meals import MealUnit
from app.domain.ports.llm import LLMUnavailable, VisionClient

Model = TypeVar("Model", bound=BaseModel)


# nnkienn: số đọc từ ảnh chỉ là gợi ý trong miền cân nặng hợp lệ
class WeightPhotoReading(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    weight_kg: Annotated[float, Field(ge=30, le=250, allow_inf_nan=False)] | None


# nnkienn: đọc ảnh qua model đã chọn theo hồ sơ và luôn kiểm tra đầu ra bằng schema
async def read_photo(
    vision: VisionClient, image: bytes, system: str, schema: type[Model],
    *, prompt: str = "Đọc ảnh đính kèm.",
) -> Model:
    try:
        with attempt("weight_photo", "scale_photo_v1", vision):
            async with asyncio.timeout(45):
                raw = await vision.complete_json(system, prompt, image=image)
            return schema.model_validate_json(raw)
    except (LLMUnavailable, TimeoutError, ValidationError) as error:
        raise PhotoUnavailable("Chưa đọc được ảnh. Bạn có thể nhập tay.") from error


LabelGrams = Annotated[float, Field(ge=0, le=3000, allow_inf_nan=False)]


# nnkienn: dữ liệu nhãn chỉ dùng để điền biểu mẫu, chưa có lượng đã ăn
class LabelPhotoReading(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, str_strip_whitespace=True)

    name: Annotated[str, Field(min_length=1, max_length=160)] | None
    unit: MealUnit
    reference_kcal: Annotated[float, Field(ge=0, le=10000, allow_inf_nan=False)]
    protein_g: LabelGrams | None
    fat_g: LabelGrams | None
    carb_g: LabelGrams | None

    # nnkienn: chặn số sai miền như khi nhập nhãn thủ công
    @model_validator(mode="after")
    def validate_mass(self) -> Self:
        grams = (self.protein_g, self.fat_g, self.carb_g)
        if self.unit == "g" and any(g is not None and g > 100 for g in grams):
            raise ValueError("Mỗi chất trên nhãn 100 g tối đa 100 g.")
        return self


# nnkienn: cho phép từ chối ảnh không đọc được mà không ép model sinh số
class LabelObservation(BaseModel):
    model_config = ConfigDict(extra="forbid")

    label: LabelPhotoReading | None


# nnkienn: đọc lại một lần khi sai cấu trúc qua model ảnh đã chọn theo hồ sơ
async def read_label_photo(vision: VisionClient, image: bytes) -> LabelPhotoReading:
    try:
        async with asyncio.timeout(45):
            for retry in (False, True):
                try:
                    with attempt("photo", "label_photo_v1", vision):
                        raw = await vision.complete_json(
                            LABEL_PHOTO_V1, "Đọc bảng dinh dưỡng.", image=image,
                            schema=LabelObservation.model_json_schema(),
                        )
                        label = LabelObservation.model_validate_json(raw).label
                    if label is not None:
                        return label
                    break
                except ValidationError:
                    if retry:
                        raise
    except (LLMUnavailable, TimeoutError, ValidationError) as error:
        raise PhotoUnavailable("Chưa đọc được nhãn. Bạn có thể nhập tay.") from error
    raise PhotoUnavailable("Chụp rõ cột kcal và khẩu phần trên nhãn hoặc nhập tay.")
