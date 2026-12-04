import asyncio
from typing import Annotated, TypeVar

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, ValidationError

from app.domain.errors import PhotoUnavailable
from app.domain.ports.llm import LLMUnavailable, VisionClient

Model = TypeVar("Model", bound=BaseModel)


# nnkienn: model chỉ được trả danh sách tên đã nhìn thấy
class MealPhotoNames(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    names: Annotated[list[Annotated[str, StringConstraints(
        strip_whitespace=True, min_length=1, max_length=120,
    )]], Field(max_length=5)]


# nnkienn: số đọc từ ảnh chỉ là gợi ý trong miền cân nặng hợp lệ
class WeightPhotoReading(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    weight_kg: Annotated[float, Field(ge=30, le=250, allow_inf_nan=False)] | None


# nnkienn: ảnh chỉ tới model nội bộ và đầu ra luôn qua kiểm tra schema
async def read_photo(
    vision: VisionClient, image: bytes, system: str, schema: type[Model],
    *, prompt: str = "Đọc ảnh đính kèm.",
) -> Model:
    try:
        async with asyncio.timeout(45):
            raw = await vision.complete_json(system, prompt, image=image)
        return schema.model_validate_json(raw)
    except (LLMUnavailable, TimeoutError, ValidationError) as error:
        raise PhotoUnavailable("Chưa đọc được ảnh. Bạn có thể nhập tay.") from error
