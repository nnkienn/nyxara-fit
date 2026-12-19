from dataclasses import dataclass, field
from datetime import date, datetime, time
from typing import Literal
from uuid import UUID

from app.domain.auth.accounts import UIMode
from app.domain.nutrition.targets import ActivityLevel, BodyProfile, Goal, Sex
from app.domain.training.catalog import translate_explanation
from app.domain.training.exercises import Joint, Pattern
from app.domain.training.progression import Prescription, SetLog

Setting = Literal["gym", "home", "park", "other"]
TechComfort = Literal["comfortable", "limited"]
ScreeningResult = Literal["ok", "caution", "stop"]
OnboardingStage = Literal["verify_email", "consent", "profile", "ready"]
PlanStatus = Literal["needs_screening", "stopped", "ready"]
StartingGoal = Literal["meal", "training"]
StoredStartingGoal = StartingGoal | Literal["pending"]
DisplayGoal = Goal | Literal["other"]
ActiveGate = Literal["verify_email", "consent", "profile", "starting_goal", "ready"]
WorkoutGate = Literal[
    "verify_email", "consent", "profile", "screening", "stopped", "needs_plan", "ready",
]
SettingsSection = Literal[
    "general", "profile", "screening", "goal", "notifications", "memory", "data", "withdraw",
    "billing",
]
ScreeningQuestionKey = Literal[
    "chest_pain",
    "unusual_breathlessness",
    "dizziness_or_fainting",
    "heart_disease",
    "uncontrolled_condition",
    "pregnant",
    "recent_injury",
    "controlled_hypertension",
    "takes_medication",
]

SCREENING_QUESTION_ORDER: tuple[ScreeningQuestionKey, ...] = (
    "chest_pain",
    "unusual_breathlessness",
    "dizziness_or_fainting",
    "heart_disease",
    "uncontrolled_condition",
    "pregnant",
    "recent_injury",
    "controlled_hypertension",
    "takes_medication",
)


# nnkienn: nhóm dụng cụ theo nơi tập do backend định nghĩa
@dataclass(frozen=True)
class EquipmentGroups:
    home: tuple[str, ...] = ("backpack", "band", "chair", "counter", "dumbbell", "mat", "wall")
    gym: tuple[str, ...] = (
        "barbell", "bench", "cable", "rack", "back_extension_bench",
        "leg_press_machine", "chest_press_machine", "row_machine", "shoulder_press_machine",
    )
    park: tuple[str, ...] = ("pullup_bar",)


# nnkienn: siêu dữ liệu biểu mẫu hồ sơ và sàng lọc an toàn do backend phát hành
@dataclass(frozen=True)
class HealthOptions:
    equipment_groups: EquipmentGroups = field(default_factory=EquipmentGroups)
    screening_questions: tuple[ScreeningQuestionKey, ...] = SCREENING_QUESTION_ORDER
    goal_choices: tuple[DisplayGoal, ...] = (
        "lose_fat", "gain_muscle", "maintain", "stay_healthy", "other",
    )
    setting_choices: tuple[Setting, ...] = ("home", "gym", "park", "other")
    sessions_min: int = 1
    sessions_max: int = 7
    default_sessions_per_week: int = 3
    height_cm_min: int = 120
    height_cm_max: int = 220
    weight_kg_min: int = 30
    weight_kg_max: int = 250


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
    display_goal: DisplayGoal | None = None

    def __post_init__(self) -> None:
        if self.display_goal is None:
            display = "other" if self.goal == "stay_healthy" and self.goal_note else self.goal
            object.__setattr__(self, "display_goal", display)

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


# nnkienn: danh mục cài đặt khả dụng theo trạng thái sức khỏe và chế độ giao diện
def available_settings_for(
    stage: OnboardingStage, plan_status: PlanStatus, choose_starting_goal: bool,
    *, simple: bool = False,
) -> tuple[SettingsSection, ...]:
    ready = stage == "ready"
    sections: list[SettingsSection] = ["general"]
    if ready:
        sections.append("profile")
        if not simple and plan_status != "needs_screening":
            sections.append("screening")
        if not choose_starting_goal:
            sections.append("goal")
        sections.append("notifications")
        if not simple:
            sections.append("memory")
        sections.extend(("data", "withdraw"))
    sections.append("billing")
    return tuple(sections)


# nnkienn: thông tin bên kiểm soát dữ liệu trả từ backend cho màn đồng ý
@dataclass(frozen=True)
class DataController:
    name: str
    contact_email: str


# nnkienn: trạng thái bước tiếp theo, cổng màn hình và siêu dữ liệu biểu mẫu từ backend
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
    has_active_plan: bool = False
    active_gate: ActiveGate = "ready"
    workout_gate: WorkoutGate = "ready"
    caution_advice: str | None = None
    available_settings_sections: tuple[SettingsSection, ...] = ()
    simple_settings_sections: tuple[SettingsSection, ...] = ()
    options: HealthOptions = field(default_factory=HealthOptions)
    data_controller: DataController = field(default_factory=lambda: DataController("", ""))

    def __post_init__(self) -> None:
        if self.stage != "ready":
            gate: ActiveGate = self.stage
            wgate: WorkoutGate = self.stage
        else:
            gate = "starting_goal" if self.choose_starting_goal else "ready"
            if self.plan_status == "needs_screening":
                wgate = "screening"
            elif self.plan_status == "stopped":
                wgate = "stopped"
            elif not self.has_active_plan:
                wgate = "needs_plan"
            else:
                wgate = "ready"
        object.__setattr__(self, "active_gate", gate)
        object.__setattr__(self, "workout_gate", wgate)
        if self.caution_advice is None and self.screening and self.screening.result != "ok":
            object.__setattr__(self, "caution_advice", self.screening.advice)
        if not self.available_settings_sections:
            object.__setattr__(
                self, "available_settings_sections",
                available_settings_for(
                    self.stage, self.plan_status, self.choose_starting_goal, simple=False,
                ),
            )
        if not self.simple_settings_sections:
            object.__setattr__(
                self, "simple_settings_sections",
                available_settings_for(
                    self.stage, self.plan_status, self.choose_starting_goal, simple=True,
                ),
            )


# nnkienn: điểm đến sau khi lưu lựa chọn bắt đầu
@dataclass(frozen=True)
class StartingGoalSelection:
    goal: StartingGoal
    destination: Literal["meal_entry", "training_setup"]


# nnkienn: ô đã chọn bài hoặc để trống khi thiếu bài phù hợp, kèm số hiệp đã ghi trong buổi
@dataclass(frozen=True)
class PlanItem:
    pattern: Pattern
    exercise_id: str | None
    name_vi: str | None
    explanation: str
    position: int
    prescription: Prescription | None = None
    load_reason: str | None = None
    name_en: str | None = None
    explanation_en: str | None = None
    sets_completed: int = 0
    logged_sets: tuple[SetLog, ...] = ()

    def __post_init__(self) -> None:
        if self.explanation_en is None:
            object.__setattr__(self, "explanation_en", translate_explanation(self.explanation))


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
