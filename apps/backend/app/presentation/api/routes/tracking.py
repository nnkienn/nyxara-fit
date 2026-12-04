from collections.abc import AsyncIterator
from datetime import date
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field

from app.application.food_tracking_photos import WeightPhotoReading, read_photo
from app.application.prompts.food_tracking import SCALE_PHOTO_V1
from app.application.tracking import TrackingService
from app.domain.calories import WeighIn
from app.domain.tracking import MAX_WATER_ENTRY_ML, ActivityReport, Period, WaterDay, WaterEntry
from app.infrastructure.adapters.health.store import SQLHealthStore
from app.infrastructure.adapters.tracking.store import SQLTrackingStore
from app.presentation.api.auth_dependencies import CurrentActor
from app.presentation.api.food_tracking_photos import PHOTO_REQUEST, local_photo

router = APIRouter()


# nnkienn: chỉ nhận ngày và số ml của lần ghi nước
class WaterInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    day: date
    amount_ml: Annotated[int, Field(strict=True, gt=0, le=MAX_WATER_ENTRY_ML)]


WeightKg = Annotated[Decimal, Field(ge=30, le=250, max_digits=5, decimal_places=2)]


# nnkienn: giá trị người dùng đã xem để xác nhận khi cân nặng thay đổi nhiều
class PreviousWeightInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    day: date
    weight_kg: WeightKg


# nnkienn: kiểm số cân và chỉ nhận xác nhận gắn với lần cân trước thực tế
class WeightInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    weight_kg: WeightKg
    confirmed_previous: PreviousWeightInput | None = None


# nnkienn: hợp đồng phản hồi khi cần xác nhận số cân chênh hơn 3 kg
class WeightConfirmationResponse(BaseModel):
    detail: str
    code: Literal["weight_confirmation_required"]
    previous: WeighIn


# nnkienn: nối quyền hồ sơ và nhật ký vào một kết nối Postgres
async def tracking_service(request: Request) -> AsyncIterator[TrackingService]:
    async with request.app.state.session_factory() as session:
        yield TrackingService(SQLTrackingStore(session), SQLHealthStore(session))


Tracking = Annotated[TrackingService, Depends(tracking_service)]


# nnkienn: đặt tổng cả ngày và trang lần uống trong cùng phản hồi
@router.get("/water-logs", tags=["Nhật ký nước uống"], operation_id="listWaterLogs")
async def list_water_logs(
    actor: CurrentActor, service: Tracking, response: Response, day: date | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> WaterDay:
    response.headers["Cache-Control"] = "no-store"
    return await service.water_day(actor, day, limit, offset)


# nnkienn: tải lại một lần ghi trước khi sửa
@router.get("/water-logs/{entry_id}", tags=["Nhật ký nước uống"], operation_id="getWaterLog")
async def get_water_log(
    entry_id: UUID, actor: CurrentActor, service: Tracking, response: Response,
) -> WaterEntry:
    response.headers["Cache-Control"] = "no-store"
    return await service.water(actor, entry_id)


# nnkienn: ghi hoặc sửa lần uống, gửi lại cùng UUID không cộng trùng
@router.put("/water-logs/{entry_id}", tags=["Nhật ký nước uống"], operation_id="putWaterLog",
            responses={201: {"model": WaterEntry, "description": "Đã tạo lần ghi nước."}})
async def put_water_log(
    entry_id: UUID, payload: WaterInput, actor: CurrentActor, service: Tracking, response: Response,
) -> WaterEntry:
    entry, created = await service.save_water(actor, entry_id, payload.day, payload.amount_ml)
    response.headers["Cache-Control"] = "no-store"
    if created:
        response.status_code = 201
    return entry


# nnkienn: bỏ lần ghi để tổng ngày và báo cáo đọc được ngay số mới
@router.delete("/water-logs/{entry_id}", tags=["Nhật ký nước uống"], status_code=204,
               operation_id="deleteWaterLog")
async def delete_water_log(entry_id: UUID, actor: CurrentActor, service: Tracking) -> None:
    await service.delete_water(actor, entry_id)


# nnkienn: trả lịch sử cân từ ngày được chọn hoặc hôm nay theo múi giờ hồ sơ
@router.get("/weight-logs", tags=["Nhật ký cân nặng"], operation_id="listWeightLogs")
async def list_weight_logs(
    actor: CurrentActor, service: Tracking, response: Response, through: date | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> tuple[WeighIn, ...]:
    response.headers["Cache-Control"] = "no-store"
    return await service.weight_history(actor, through, limit, offset)


# nnkienn: đọc số trên mặt cân để người dùng kiểm tra trước khi gọi API ghi
@router.post("/weight-logs/recognition/photo", tags=["Nhật ký cân nặng"],
             operation_id="recognizeWeightPhoto", openapi_extra=PHOTO_REQUEST)
async def recognize_weight_photo(
    request: Request, actor: CurrentActor, service: Tracking, response: Response,
) -> WeightPhotoReading:
    await service.weight_photo_access(actor)
    vision, image = await local_photo(request, str(actor.profile_id))
    response.headers["Cache-Control"] = "no-store"
    return await read_photo(vision, image, SCALE_PHOTO_V1, WeightPhotoReading)


# nnkienn: ghi hoặc sửa số cân dùng cho báo cáo của ngày được chọn
@router.put("/weight-logs/{day}", tags=["Nhật ký cân nặng"], operation_id="putWeightLog",
            responses={
                201: {"model": WeighIn, "description": "Đã tạo số cân trong ngày."},
                409: {"model": WeightConfirmationResponse, "description": (
                    "Kiểm tra hồ sơ hoặc xác nhận mốc cân trước khi lưu."
                )},
            })
async def put_weight_log(
    day: date, payload: WeightInput, actor: CurrentActor, service: Tracking, response: Response,
) -> WeighIn:
    reading = WeighIn(day, float(payload.weight_kg))
    previous = payload.confirmed_previous
    confirmed = WeighIn(previous.day, float(previous.weight_kg)) if previous else None
    created = await service.save_weight(actor, reading, confirmed)
    response.headers["Cache-Control"] = "no-store"
    if created:
        response.status_code = 201
    return reading


# nnkienn: bỏ số cân đã nhập trong ngày
@router.delete("/weight-logs/{day}", tags=["Nhật ký cân nặng"], status_code=204,
               operation_id="deleteWeightLog")
async def delete_weight_log(day: date, actor: CurrentActor, service: Tracking) -> None:
    await service.delete_weight(actor, day)


# nnkienn: trả kỳ hiện tại, kỳ đối chiếu và biểu đồ ngày do backend chuẩn bị
@router.get("/profiles/{profile_id}/reports", tags=["Báo cáo"], operation_id="getActivityReport")
async def get_activity_report(
    profile_id: UUID, actor: CurrentActor, service: Tracking, response: Response,
    period: Period = "week", day: date | None = None,
) -> ActivityReport:
    response.headers["Cache-Control"] = "no-store"
    return await service.report(actor, profile_id, period, day)
