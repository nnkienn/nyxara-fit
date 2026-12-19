from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from functools import partial
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.application.health.profile import photo_write
from app.application.nutrition.food_tracking_photos import WeightPhotoReading
from app.application.tracking.today_brief import TodayBrief
from app.application.tracking.weekly_card import WeeklyCard, weekly_card
from app.application.tracking.weekly_summary import WeeklySummary
from app.domain.habit_tree import HabitTree
from app.domain.nutrition.calories import CalorieReview, WeighIn, WeightTrend
from app.domain.nutrition.energy import ActivityDay
from app.domain.nutrition.meals import DailyMeals, MealsWithoutTarget
from app.domain.tracking import (
    MAX_ACTIVITY_MINUTES,
    MAX_WATER_ENTRY_ML,
    ActivityEntry,
    ActivityKind,
    ActivityOptions,
    ActivityReport,
    Intensity,
    JournalDaysResponse,
    Period,
    WaterDay,
    WaterEntry,
)
from app.domain.training.workout import TodayWorkout
from app.presentation.api.auth_dependencies import Auth, CurrentActor
from app.presentation.api.dependencies import BackupAI, Meals, TodayWorkouts, Tracking
from app.presentation.api.photo_upload import PHOTO_REQUEST, read_photo_upload, select_vision

router = APIRouter()


# nnkienn: chỉ nhận thông tin tự khai, không nhận mã hồ sơ hoặc kcal
class ActivityInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    day: date | None = None
    kind: ActivityKind
    minutes: Annotated[int, Field(strict=True, ge=1, le=MAX_ACTIVITY_MINUTES)]
    intensity: Intensity | None = None
    name: Annotated[str, StringConstraints(
        strip_whitespace=True, min_length=1, max_length=60, pattern=r"^[^\x00]+$",
    )] | None = None

    # nnkienn: bắt buộc tên riêng cho loại khác và mức cho các môn có bảng MET
    @model_validator(mode="after")
    def validate_activity(self):
        if (self.kind == "other") != (self.name is not None):
            raise ValueError("Chỉ nhập tên hoạt động khi chọn Khác.")
        if self.intensity is None and self.kind not in ("pickleball", "other"):
            raise ValueError("Hãy chọn mức vận động.")
        return self


# nnkienn: ghi vận động ngoài lộ trình theo ngày hồ sơ
@router.post("/activity-logs", tags=["Vận động"], operation_id="addActivity", status_code=201)
async def add_activity(
    payload: ActivityInput, actor: CurrentActor, service: Tracking, response: Response,
) -> ActivityEntry:
    response.headers["Cache-Control"] = "no-store"
    return await service.add_activity(actor, **payload.model_dump())


# nnkienn: xem một ngày hoặc khoảng ngày của chính chủ
@router.get("/activity-logs", tags=["Vận động"], operation_id="listActivities")
async def list_activities(
    actor: CurrentActor, service: Tracking, response: Response,
    day: date | None = None, through: date | None = None,
) -> list[ActivityEntry]:
    response.headers["Cache-Control"] = "no-store"
    return await service.activities(actor, day, through)


# nnkienn: trả siêu dữ liệu loại vận động, cường độ và giới hạn phút từ backend
@router.get("/activity-logs/options", tags=["Vận động"], operation_id="getActivityOptions")
async def activity_options(actor: CurrentActor, response: Response) -> ActivityOptions:
    _ = actor
    response.headers["Cache-Control"] = "no-store"
    return ActivityOptions()


# nnkienn: thẻ vận động trong ngày của hồ sơ đăng nhập
@router.get("/activity-logs/today", tags=["Vận động"], operation_id="todayActivity")
async def today_activity(
    actor: CurrentActor, service: Tracking, response: Response,
) -> ActivityDay:
    response.headers["Cache-Control"] = "no-store"
    return await service.today_activity(actor)


# nnkienn: bỏ lần ghi vận động nhập nhầm
@router.delete("/activity-logs/{entry_id}", tags=["Vận động"], operation_id="deleteActivity",
               status_code=204)
async def delete_activity(entry_id: UUID, actor: CurrentActor, service: Tracking) -> None:
    await service.delete_activity(actor, entry_id)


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


# nnkienn: trả bản ghi vừa lưu kèm tổng ngày và cờ vừa chạm mốc để FE không gọi thêm lượt đọc
@dataclass(frozen=True)
class WaterSaveResponse(WaterEntry):
    day_summary: WaterDay | None = None
    goal_just_reached: bool = False


# nnkienn: ghi hoặc sửa lần uống, gửi lại cùng UUID không cộng trùng
@router.put("/water-logs/{entry_id}", tags=["Nhật ký nước uống"], operation_id="putWaterLog",
            responses={201: {"model": WaterSaveResponse, "description": "Đã tạo lần ghi nước."}})
async def put_water_log(
    entry_id: UUID, payload: WaterInput, actor: CurrentActor, service: Tracking, response: Response,
) -> WaterSaveResponse:
    entry, created, summary, just_reached = await service.save_water_with_summary(
        actor, entry_id, payload.day, payload.amount_ml,
    )
    response.headers["Cache-Control"] = "no-store"
    if created:
        response.status_code = 201
    return WaterSaveResponse(
        entry.id, entry.day, entry.amount_ml, entry.created_at,
        day_summary=summary, goal_just_reached=just_reached,
    )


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


# nnkienn: chênh lần cân gần nhất và xu hướng hai tuần cho thẻ dao động cân
@router.get("/weight-logs/trend", tags=["Nhật ký cân nặng"], operation_id="getWeightTrend")
async def weight_log_trend(
    actor: CurrentActor, service: Tracking, response: Response, through: date | None = None,
) -> WeightTrend:
    response.headers["Cache-Control"] = "no-store"
    return await service.weight_trend(actor, through)


# nnkienn: đọc số trên mặt cân để người dùng kiểm tra trước khi gọi API ghi
@router.post("/weight-logs/recognition/photo", tags=["Nhật ký cân nặng"],
             operation_id="recognizeWeightPhoto", openapi_extra=PHOTO_REQUEST)
async def recognize_weight_photo(
    auth: Auth, request: Request, actor: CurrentActor, service: Tracking,
    backup: BackupAI, response: Response,
) -> WeightPhotoReading:
    await service.weight_photo_access(actor)
    vision = await select_vision(request, actor, backup)
    image = await read_photo_upload(request, actor, auth)
    response.headers["Cache-Control"] = "no-store"
    return await request.app.state.photo_cache.recognize(
        actor.profile_id, "weight-v1", image, WeightPhotoReading,
        partial(service.recognize_photo, vision, image),
        photo_write(service.health, actor.profile_id),
    )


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
    period: Period = "week", day: date | None = None, include_activities: bool = False,
) -> ActivityReport:
    response.headers["Cache-Control"] = "no-store"
    return await service.report(
        actor, profile_id, period, day, include_activities=include_activities,
    )


# nnkienn: danh sách ngày có bữa ăn hoặc nước uống cho dải ngày Nhật ký trong một request
@router.get("/profiles/{profile_id}/journal-days", tags=["Báo cáo"],
            operation_id="listJournalDays")
async def list_journal_days(
    profile_id: UUID, start_day: date, end_day: date,
    actor: CurrentActor, service: Tracking, response: Response,
) -> JournalDaysResponse:
    response.headers["Cache-Control"] = "no-store"
    return await service.journal_days(actor, profile_id, start_day, end_day)


# nnkienn: trả kết quả xét calo mới nhất của chính người đăng nhập
@router.get("/profiles/me/calorie-review", tags=["Báo cáo"], operation_id="getCalorieReview")
async def get_calorie_review(actor: CurrentActor, service: Tracking, response: Response
                             ) -> CalorieReview | None:
    response.headers["Cache-Control"] = "no-store"
    return await service.calorie_status(actor)


# nnkienn: tóm tắt cá nhân cho màn Hôm nay của chính người đăng nhập
@router.get("/profiles/me/today", tags=["Báo cáo"], operation_id="getTodayBrief")
async def get_today_brief(actor: CurrentActor, service: Tracking, response: Response) -> TodayBrief:
    response.headers["Cache-Control"] = "no-store"
    return await service.today_brief(actor)


# nnkienn: tóm tắt tuần theo cùng phân quyền với báo cáo, chỉ chính chủ xem chỉnh calo
@router.get("/profiles/{profile_id}/weekly-summary", tags=["Báo cáo"],
            operation_id="getWeeklySummary")
async def get_weekly_summary(
    profile_id: UUID, actor: CurrentActor, service: Tracking, response: Response,
    day: date | None = None,
) -> WeeklySummary:
    response.headers["Cache-Control"] = "no-store"
    return await service.weekly_summary(actor, profile_id, day)


# nnkienn: thẻ tuần chỉ lấy hồ sơ từ phiên, không nhận mã hồ sơ trên URL
@router.get("/profiles/me/weekly-card", tags=["Báo cáo"], operation_id="getWeeklyCard")
async def get_weekly_card(
    request: Request, actor: CurrentActor, service: Tracking, response: Response,
    day: date | None = None,
) -> WeeklyCard:
    response.headers["Cache-Control"] = "no-store"
    web_url = str(request.app.state.settings.auth_public_web_url)
    return await weekly_card(service, actor, day, web_url)


# nnkienn: cây thói quen — độ lớn cây, tâm trạng và ba việc hôm nay của chính chủ
@router.get("/habit-tree", tags=["Cây thói quen"], operation_id="getHabitTree")
async def get_habit_tree(actor: CurrentActor, service: Tracking, response: Response) -> HabitTree:
    response.headers["Cache-Control"] = "no-store"
    return await service.habit_tree(actor)


# nnkienn: gói tổng hợp toàn màn Hôm nay trong một request thay cho 6–8 lượt gọi rời trên FE
class HomeSnapshot(BaseModel):
    day: date
    workout: TodayWorkout
    meals: DailyMeals | MealsWithoutTarget
    water: WaterDay
    brief: TodayBrief
    habit_tree: HabitTree
    week_report: ActivityReport


# nnkienn: trả toàn bộ dữ liệu màn Hôm nay của chính người đăng nhập trong một điểm cuối
@router.get("/profiles/me/home", tags=["Báo cáo"], operation_id="getHomeSnapshot")
async def get_home_snapshot(
    actor: CurrentActor, tracking: Tracking, workouts: TodayWorkouts, meals: Meals,
    response: Response, preview: bool = True,
) -> HomeSnapshot:
    response.headers["Cache-Control"] = "no-store"
    workout = await workouts.today_workout(actor, preview=preview, mark_active=True)
    meal_day = await meals.today(actor, limit=1, offset=0)
    water = await tracking.water_day(actor, None, limit=1, offset=0)
    brief = await tracking.today_brief(actor)
    tree = await tracking.habit_tree(actor)
    week_report = await tracking.report(actor, actor.profile_id, "week", None)
    return HomeSnapshot(
        day=brief.day,
        workout=workout,
        meals=meal_day,
        water=water,
        brief=brief,
        habit_tree=tree,
        week_report=week_report,
    )


# nnkienn: cây thói quen — tưới cây hôm nay, gửi lại trong ngày không cộng thêm
@router.post("/habit-tree/water", tags=["Cây thói quen"], operation_id="waterHabitTree")
async def water_habit_tree(actor: CurrentActor, service: Tracking, response: Response) -> HabitTree:
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Reminders-Refresh"] = "1"
    return await service.water_tree(actor)
