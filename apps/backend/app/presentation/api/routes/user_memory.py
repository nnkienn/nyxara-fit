from typing import Annotated

from fastapi import APIRouter, Response
from pydantic import BaseModel, ConfigDict, StringConstraints

from app.application.health.user_memory import MemoryField
from app.domain.health.memory import MemoryKind
from app.presentation.api.auth_dependencies import CurrentActor
from app.presentation.api.dependencies import UserMemory

router = APIRouter(prefix="/profiles/me/user-memory", tags=["AI"])


# nnkienn: gửi mã lựa chọn đã xác nhận hoặc null khi muốn xoá
class MemoryInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    value: Annotated[str, StringConstraints(min_length=1, max_length=100)] | None


# nnkienn: dữ liệu sở thích chỉ trả cho chính chủ trong phiên
@router.get("", operation_id="getUserMemory")
async def get_user_memory(
    actor: CurrentActor, service: UserMemory, response: Response,
) -> tuple[MemoryField, ...]:
    response.headers["Cache-Control"] = "no-store"
    return await service.settings(actor)


# nnkienn: lưu hoặc xoá lựa chọn của chính chủ qua quyền và CSRF hiện hành
@router.put("/{kind}", operation_id="setUserMemory")
async def set_user_memory(
    kind: MemoryKind, payload: MemoryInput, actor: CurrentActor,
    service: UserMemory, response: Response,
) -> tuple[MemoryField, ...]:
    response.headers["Cache-Control"] = "no-store"
    return await service.save(actor, kind, payload.value)
