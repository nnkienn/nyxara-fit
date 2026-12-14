from dataclasses import dataclass
from datetime import date, datetime, time
from typing import Literal
from uuid import UUID

from app.domain.auth.accounts import UIMode
from app.domain.nutrition.targets import ActivityLevel, BodyProfile, Goal, Sex
from app.domain.training.exercises import Joint, Pattern
from app.domain.training.progression import Prescription

Setting = Literal["gym", "home", "park", "other"]
TechComfort = Literal["comfortable", "limited"]
ScreeningResult = Literal["ok", "caution", "stop"]
OnboardingStage = Literal["verify_email", "consent", "profile", "ready"]
PlanStatus = Literal["needs_screening", "stopped", "ready"]
StartingGoal = Literal["meal", "training"]
StoredStartingGoal = StartingGoal | Literal["pending"]


# nnkienn: dữ liệu sức khỏe chỉ có sau khi người dùng đồng ý
@dataclass(frozen=True)
class HealthProfile:
    sex: Sex
    birth_date: date
    height_cm: float
    weight_kg: float
    activity_level: ActivityLevel
    goal: Goal
    setting: Setting
    equipment: frozenset[str]
    painful_joints: frozenset[Joint]
    level: Literal[1, 2, 3]
    sessions_per_week: int
    preferred_time: time | None
    timezone: str = "Asia/Ho_Chi_Minh"
    tech_comfort: TechComfort | None = None
    goal_note: str | None = None
    setting_note: str | None = None

    # nnkienn: công viên và nơi khác dùng kho bài di động, vẫn lọc đúng dụng cụ có sẵn
    @property
    def catalog_setting(self) -> Literal["gym", "home"]:
        return "gym" if self.setting == "gym" else "home"


# nnkienn: câu trả lời có/không dùng trước khi lên lộ trình
@dataclass(frozen=True)
class ScreeningAnswers:
    chest_pain: bool
    unusual_breathlessness: bool
    dizziness_or_fainting: bool
    heart_disease: bool
    uncontrolled_condition: bool
    pregnant: bool
    recent_injury: bool
    controlled_hypertension: bool
    takes_medication: bool


# nnkienn: kết quả sàng lọc và lời nhắc an toàn từ backend
@dataclass(frozen=True)
class Screening:
    id: UUID
    result: ScreeningResult
    advice: str
    created_at: datetime


# nnkienn: trạng thái bước tiếp theo để frontend hiển thị
@dataclass(frozen=True)
class HealthStatus:
    stage: OnboardingStage
    plan_status: PlanStatus
    consent_version: str
    health: HealthProfile | None
    screening: Screening | None
    recommended_ui_mode: UIMode | None = None
    starting_goal: StartingGoal | None = None
    choose_starting_goal: bool = False


# nnkienn: điểm đến sau khi lưu lựa chọn bắt đầu
@dataclass(frozen=True)
class StartingGoalSelection:
    goal: StartingGoal
    destination: Literal["meal_entry", "training_setup"]


# nnkienn: ô đã chọn bài hoặc để trống khi thiếu bài phù hợp
@dataclass(frozen=True)
class PlanItem:
    pattern: Pattern
    exercise_id: str | None
    name_vi: str | None
    explanation: str
    position: int
    prescription: Prescription | None = None
    load_reason: str | None = None


# nnkienn: buổi tập vào ngày địa phương của hồ sơ, kèm cờ còn sửa được do backend tính
@dataclass(frozen=True)
class PlanSession:
    day: date
    items: tuple[PlanItem, ...]
    id: UUID
    editable: bool = False


# nnkienn: lộ trình thuộc tuần và dữ liệu sàng lọc đang có hiệu lực
@dataclass(frozen=True)
class Plan:
    id: UUID
    week_start: date
    sessions: tuple[PlanSession, ...]
    screening: Literal["ok", "caution"]
    today_session: PlanSession | None = None
    revision: int = 0


# nnkienn: trả những ngày còn trống có thể dời buổi trong tuần
@dataclass(frozen=True)
class SessionSchedule:
    plan_id: UUID
    revision: int
    session_id: UUID
    day: date
    available_days: tuple[date, ...]


# nnkienn: tính tuổi tròn từ ngày sinh và ngày địa phương
def body_profile(health: HealthProfile, today: date) -> BodyProfile:
    born = health.birth_date
    age = today.year - born.year - ((today.month, today.day) < (born.month, born.day))
    return BodyProfile(
        health.sex, age, health.height_cm, health.weight_kg, health.activity_level, health.goal
    )
