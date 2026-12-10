from typing import Annotated

from fastapi import APIRouter, Response
from pydantic import BaseModel, ConfigDict, Field, StrictBool

from app.application.health.ai_preferences import AIPreference
from app.presentation.api.auth_dependencies import CurrentActor
from app.presentation.api.dependencies import Preferences

router = APIRouter(prefix="/profiles/me/ai-preferences", tags=["AI"])


# nnkienn: buộc lựa chọn gắn với phiên bản thông báo mà người dùng đã đọc
class AIPreferenceInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    notice: Annotated[str, Field(pattern=r"^[a-f0-9]{64}$")]
    allowed: StrictBool


# nnkienn: hiển thị cụ thể nhà cung cấp hoặc trạng thái chưa cấu hình
@router.get("", operation_id="getAIPreferences")
async def get_ai_preferences(
    actor: CurrentActor, service: Preferences, response: Response,
) -> AIPreference:
    response.headers["Cache-Control"] = "no-store"
    return await service.preference(actor)


# nnkienn: lưu quyền dự phòng chính chủ qua kiểm tra phiên và CSRF hiện có
@router.put("", operation_id="setAIPreferences")
async def set_ai_preferences(
    payload: AIPreferenceInput, actor: CurrentActor, service: Preferences, response: Response,
) -> AIPreference:
    response.headers["Cache-Control"] = "no-store"
    return await service.save(actor, payload.notice, payload.allowed)
