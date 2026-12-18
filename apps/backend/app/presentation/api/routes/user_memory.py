from dataclasses import replace
from typing import Annotated

from fastapi import APIRouter, Query, Response
from pydantic import BaseModel, ConfigDict, StringConstraints

from app.application.health.user_memory import MemoryField
from app.domain.health.memory import MemoryKind
from app.domain.text import terms
from app.presentation.api.auth_dependencies import CurrentActor
from app.presentation.api.dependencies import UserMemory

router = APIRouter(prefix="/profiles/me/user-memory", tags=["AI"])


# nnkienn: gửi mã lựa chọn đã xác nhận hoặc null khi muốn xoá
class MemoryInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    value: Annotated[str, StringConstraints(min_length=1, max_length=100)] | None


# nnkienn: dữ liệu sở thích chỉ trả cho chính chủ trong phiên, hỗ trợ lọc món quen trên máy chủ
@router.get("", operation_id="getUserMemory")
async def get_user_memory(
    actor: CurrentActor, service: UserMemory, response: Response,
    q: Annotated[str | None, Query(max_length=120)] = None,
) -> tuple[MemoryField, ...]:
    response.headers["Cache-Control"] = "no-store"
    fields = await service.settings(actor)
    if q and (needle := terms(q)):
        filtered: list[MemoryField] = []
        for field in fields:
            if field.kind != "usual_dish":
                filtered.append(field)
                continue
            options = tuple(
                opt for opt in field.options
                if all(any(token in word for word in terms(opt.label)) for token in needle)
            )
            filtered.append(replace(field, options=options))
        return tuple(filtered)
    return fields


# nnkienn: lưu hoặc xoá lựa chọn của chính chủ qua quyền và CSRF hiện hành
@router.put("/{kind}", operation_id="setUserMemory")
async def set_user_memory(
    kind: MemoryKind, payload: MemoryInput, actor: CurrentActor,
    service: UserMemory, response: Response,
) -> tuple[MemoryField, ...]:
    response.headers["Cache-Control"] = "no-store"
    return await service.save(actor, kind, payload.value)
