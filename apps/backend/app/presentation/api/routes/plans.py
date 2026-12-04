from time import perf_counter
from uuid import UUID

from fastapi import APIRouter

from app.domain.health import Plan
from app.infrastructure.adapters.llm.metrics import observe
from app.presentation.api.auth_dependencies import CurrentActor
from app.presentation.api.health_dependencies import Health

router = APIRouter(tags=["Sức khỏe"])


# nnkienn: lấy lộ trình hợp lệ của tuần hiện tại
@router.get("/plans/{profile_id}", operation_id="getPlan")
async def current_plan(profile_id: UUID, actor: CurrentActor, service: Health) -> Plan | None:
    return await service.current_plan(actor, profile_id)


# nnkienn: sinh lộ trình từ hồ sơ và kết quả sàng lọc hiện hành
@router.post("/plans/{profile_id}", operation_id="createPlan")
async def create_plan(profile_id: UUID, actor: CurrentActor, service: Health) -> Plan:
    started = perf_counter()
    plan = await service.create_plan(actor, profile_id)
    observe("create_plan", "served", perf_counter() - started)
    return plan
