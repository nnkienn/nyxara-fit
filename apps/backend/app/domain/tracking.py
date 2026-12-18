from calendar import monthrange
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Literal
from uuid import UUID

from app.domain.numbers import round_half_up
from app.domain.nutrition.meals import MealMacros, sum_macros
from app.domain.training.workout import PersonalRecord

ActivityKind = Literal[
    "walking", "running", "cycling", "dancing", "swimming", "pickleball", "other",
]
Intensity = Literal["light", "moderate", "vigorous"]
MAX_ACTIVITY_MINUTES = 600
ACTIVE_MINUTES = 10
Period = Literal["day", "week", "month"]
MAX_WATER_ENTRY_ML = 3000
WATER_GLASS_ML = 250
# nnkienn: mốc theo dõi 8 ly của ứng dụng, tham khảo hướng dẫn NHS về 6–8 ly chất lỏng
WATER_TRACKING_GOAL_ML = 8 * WATER_GLASS_ML


# nnkienn: vận động tự ghi theo ngày hồ sơ, giữ nguyên số phút thực
@dataclass(frozen=True)
class FreeActivity:
    id: UUID
    day: date
    kind: ActivityKind
    minutes: int
    intensity: Intensity | None
    name: str | None
    created_at: datetime


# nnkienn: số kcal chỉ có khi đủ dữ liệu ước tính
@dataclass(frozen=True)
class ActivityEntry(FreeActivity):
    estimated_kcal: int | None


# nnkienn: một lần ghi nước thuộc ngày địa phương được người dùng chọn
@dataclass(frozen=True)
class WaterEntry:
    id: UUID
    day: date
    amount_ml: int
    created_at: datetime


# nnkienn: trạng thái hiển thị từng ly nước do backend tính sẵn
@dataclass(frozen=True)
class WaterGlass:
    amount_ml: int
    fill: float
    is_next: bool


# nnkienn: tổng cả ngày độc lập với trang nhật ký được trả về
@dataclass(frozen=True)
class WaterDay:
    day: date
    total_ml: int
    total: int
    entries: tuple[WaterEntry, ...]
    goal_ml: int
    glass_ml: int
    remaining_ml: int
    glasses_ml: tuple[int, ...]
    goal_reached: bool = False
    presets_ml: tuple[int, ...] = ()
    glasses: tuple[WaterGlass, ...] = ()
    min_amount_ml: int = 1
    max_amount_ml: int = MAX_WATER_ENTRY_ML

    # nnkienn: trả lượng đã ghi của từng ly, mức thêm nhanh và trạng thái đạt mục tiêu
    @classmethod
    def from_logs(
        cls, day: date, total_ml: int, total: int, entries: tuple[WaterEntry, ...]
    ) -> "WaterDay":
        remaining = max(0, WATER_TRACKING_GOAL_ML - total_ml)
        glasses_ml = tuple(
            min(WATER_GLASS_ML, max(0, total_ml - start))
            for start in range(0, WATER_TRACKING_GOAL_ML, WATER_GLASS_ML)
        )
        next_index = next(
            (i for i, ml in enumerate(glasses_ml) if ml < WATER_GLASS_ML), -1,
        )
        glasses = tuple(
            WaterGlass(
                ml,
                min(1.0, ml / WATER_GLASS_ML) if WATER_GLASS_ML > 0 else 0.0,
                i == next_index,
            )
            for i, ml in enumerate(glasses_ml)
        )
        raw_presets = (
            max(50, int(round_half_up(WATER_GLASS_ML / 2))),
            WATER_GLASS_ML,
            min(MAX_WATER_ENTRY_ML, WATER_GLASS_ML * 2),
        )
        presets = tuple(dict.fromkeys(
            value for value in raw_presets if 1 <= value <= MAX_WATER_ENTRY_ML
        ))
        return cls(
            day, total_ml, total, entries, WATER_TRACKING_GOAL_ML, WATER_GLASS_ML,
            remaining, glasses_ml,
            goal_reached=remaining == 0,
            presets_ml=presets,
            glasses=glasses,
        )


# nnkienn: số liệu dinh dưỡng từ nhật ký nước và bữa ăn đã xác nhận
@dataclass(frozen=True)
class NutritionTotals:
    water_ml: int = 0
    water_entries: int = 0
    consumed_calories: int = 0
    confirmed_meals: int = 0
    consumed_macros: MealMacros = MealMacros(0, 0, 0)


# nnkienn: vòng vận động và số ngày hoạt động dùng cùng một mốc
def active_day_progress(completed_workouts: int, minutes: int) -> float:
    return 1.0 if completed_workouts else min(1.0, minutes / ACTIVE_MINUTES)


# nnkienn: dữ liệu biểu đồ theo ngày, để trống cân nặng khi chưa cân
@dataclass(frozen=True)
class ReportDay:
    day: date
    nutrition: NutritionTotals | None
    activity_minutes: int
    completed_workouts: int
    completed_sets: int
    had_pain: bool
    weight_kg: float | None
    pain_reports: int | None = 0
    partial_workouts: int = 0
    activities: tuple[ActivityEntry, ...] = ()

    # nnkienn: một ngày được tính một lần kể cả khi có cả hai loại vận động
    @property
    def active(self) -> bool:
        return active_day_progress(self.completed_workouts, self.activity_minutes) == 1


# nnkienn: tính biến động cân từ lần ghi đầu và cuối trong kỳ
@dataclass(frozen=True)
class ReportTotals:
    active_days: int
    nutrition: NutritionTotals | None
    activity_minutes: int
    completed_workouts: int
    completed_sets: int
    days_with_pain: int
    weigh_ins: int
    first_weight_kg: float | None
    last_weight_kg: float | None
    weight_change_kg: float | None
    average_calories: int | None
    pain_reports: int | None = 0
    partial_workouts: int = 0


# nnkienn: phân biệt ngày kết thúc theo lịch và ngày cuối thực sự được tổng hợp
@dataclass(frozen=True)
class ReportWindow:
    start_day: date
    end_day: date
    through_day: date
    totals: ReportTotals


# nnkienn: thông số chuẩn cho loại vận động để FE không tự hardcode luật miễn cường độ
@dataclass(frozen=True)
class ActivityKindSpec:
    kind: ActivityKind
    intensity_required: bool
    requires_name: bool


ACTIVITY_CATALOG: tuple[ActivityKindSpec, ...] = (
    ActivityKindSpec("walking", True, False),
    ActivityKindSpec("running", True, False),
    ActivityKindSpec("cycling", True, False),
    ActivityKindSpec("dancing", True, False),
    ActivityKindSpec("swimming", True, False),
    ActivityKindSpec("pickleball", False, False),
    ActivityKindSpec("other", False, True),
)
ACTIVITY_INTENSITY_ORDER: tuple[Intensity, ...] = ("light", "moderate", "vigorous")
ACTIVITY_MINUTE_PRESETS: tuple[int, ...] = (10, 20, 30, 45, 60)


# nnkienn: siêu dữ liệu ghi vận động tự do do backend cấp
@dataclass(frozen=True)
class ActivityOptions:
    kinds: tuple[ActivityKindSpec, ...] = ACTIVITY_CATALOG
    intensities: tuple[Intensity, ...] = ACTIVITY_INTENSITY_ORDER
    minute_presets: tuple[int, ...] = ACTIVITY_MINUTE_PRESETS
    min_minutes: int = 1
    max_minutes: int = MAX_ACTIVITY_MINUTES
    max_name_length: int = 60


# nnkienn: trạng thái từng ngày cho dải 7 ngày trên Nhật ký
@dataclass(frozen=True)
class JournalDayStatus:
    day: date
    has_logs: bool
    has_meals: bool
    has_water: bool


# nnkienn: danh sách ngày đã ghi trong khoảng yêu cầu
@dataclass(frozen=True)
class JournalDaysResponse:
    today: date
    days: tuple[JournalDayStatus, ...]


# nnkienn: hợp đồng dùng chung cho báo cáo ngày, tuần và tháng
@dataclass(frozen=True)
class ActivityReport:
    profile_id: UUID
    timezone: str
    period: Period
    current: ReportWindow
    previous: ReportWindow
    days: tuple[ReportDay, ...]
    new_records: tuple[PersonalRecord, ...]
    goal_minutes: int
    today: date
    weekly_recap_day: date | None
    planned_workouts: int = 0
    active_days_goal: int = 7
    is_empty: bool = False
    has_activity: bool = False
    has_pain: bool = False
    next_day: date | None = None
    can_go_next: bool = False
    day_nutrition_status: Literal[
        "unlogged", "within_target", "outside_target", "possibly_underlogged", "unsafe_goal",
    ] | None = None


# nnkienn: tuần bắt đầu thứ Hai, tháng bám theo lịch địa phương
def period_bounds(anchor: date, period: Period) -> tuple[date, date]:
    if period == "week":
        monday = anchor - timedelta(days=anchor.weekday())
        return monday, monday + timedelta(days=6)
    if period == "month":
        return anchor.replace(day=1), anchor.replace(day=monthrange(anchor.year, anchor.month)[1])
    return anchor, anchor


# nnkienn: tổng hợp điểm biểu đồ và chỉ tính chênh lệch khi có hai lần cân
def summarize(days: tuple[ReportDay, ...]) -> ReportTotals:
    nutrition = [day.nutrition for day in days if day.nutrition is not None]
    logged = [day.consumed_calories for day in nutrition if day.confirmed_meals]
    weights = [day.weight_kg for day in days if day.weight_kg is not None]
    return ReportTotals(
        active_days=sum(day.active for day in days),
        average_calories=int(round_half_up(sum(logged) / len(logged))) if logged else None,
        nutrition=NutritionTotals(
            water_ml=sum(day.water_ml for day in nutrition),
            water_entries=sum(day.water_entries for day in nutrition),
            consumed_calories=sum(day.consumed_calories for day in nutrition),
            confirmed_meals=sum(day.confirmed_meals for day in nutrition),
            consumed_macros=sum_macros(day.consumed_macros for day in nutrition),
        ) if nutrition else None,
        activity_minutes=sum(day.activity_minutes for day in days),
        completed_workouts=sum(day.completed_workouts for day in days),
        completed_sets=sum(day.completed_sets for day in days),
        partial_workouts=sum(day.partial_workouts for day in days),
        days_with_pain=sum(day.had_pain for day in days),
        weigh_ins=len(weights),
        first_weight_kg=weights[0] if weights else None,
        last_weight_kg=weights[-1] if weights else None,
        weight_change_kg=round_half_up(weights[-1] - weights[0], 2) if len(weights) > 1 else None,
        pain_reports=(None if any(day.pain_reports is None for day in days)
                      else sum(day.pain_reports or 0 for day in days)),
    )


EventKind = Literal["card_shared", "invite_sent"]


# nnkienn: số đăng ký tính từ thứ Hai
@dataclass(frozen=True)
class WeeklyRegistrations:
    week_start: date
    registrations: int


# nnkienn: để trống tỷ lệ khi nhóm chưa tới ngày đo
@dataclass(frozen=True)
class RetentionCohort:
    day: date
    registrations: int
    d1_pct: float | None
    d7_pct: float | None
    d30_pct: float | None


# nnkienn: chỉ trả số tổng hợp cho quản trị viên
@dataclass(frozen=True)
class ProductMetrics:
    dau: int
    wau: int
    meal_and_movement_pct: float | None
    card_shared_pct: float | None
    weekly: list[WeeklyRegistrations]
    cohorts: list[RetentionCohort]
