import asyncio
from typing import Annotated, TypeVar

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.application.ai_calls import attempt
from app.domain.errors import PhotoUnavailable
from app.domain.ports.llm import LLMUnavailable, VisionClient

Model = TypeVar("Model", bound=BaseModel)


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
        with attempt("weight_photo", "scale_photo_v1", vision):
            async with asyncio.timeout(45):
                raw = await vision.complete_json(system, prompt, image=image)
            return schema.model_validate_json(raw)
    except (LLMUnavailable, TimeoutError, ValidationError) as error:
        raise PhotoUnavailable("Chưa đọc được ảnh. Bạn có thể nhập tay.") from error
