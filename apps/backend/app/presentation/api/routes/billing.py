from fastapi import APIRouter, Response

from app.application.billing import billing_plan
from app.domain.billing import BillingPlan
from app.presentation.api.auth_dependencies import Auth, CurrentActor

router = APIRouter(prefix="/billing", tags=["Gói của bạn"])


# nnkienn: trả gói và hạn mức tại thời điểm xem
@router.get("/plan", operation_id="getBillingPlan")
async def get_plan(actor: CurrentActor, service: Auth, response: Response) -> BillingPlan:
    response.headers["Cache-Control"] = "no-store"
    return await billing_plan(service.store, service.limiter, actor, service.public_web_url)


# nnkienn: chỉ bắt đầu khi người dùng chủ động yêu cầu
@router.post("/trial", operation_id="startBillingTrial")
async def start_trial(actor: CurrentActor, service: Auth, response: Response) -> BillingPlan:
    response.headers["Cache-Control"] = "no-store"
    return await billing_plan(service.store, service.limiter, actor, service.public_web_url,
                              trial=True)
