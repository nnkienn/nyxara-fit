from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    String,
    Table,
    UniqueConstraint,
    Uuid,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB

from app.infrastructure.adapters.auth.models import profiles
from app.infrastructure.adapters.exercises.models import exercises
from app.infrastructure.database import Base

metadata = Base.metadata

# nnkienn: nhật ký đồng ý chỉ ghi thêm, không khoá ngoại để giữ bằng chứng sau khi rút hoặc xoá
consent_events = Table(
    "consent_events",
    metadata,
    Column("id", Uuid, primary_key=True),
    Column("profile_id", Uuid, nullable=False, index=True),
    Column("kind", String(16), nullable=False),
    Column("action", String(16), nullable=False),
    Column("version", String, nullable=False),
    Column("occurred_at", DateTime(timezone=True), nullable=False),
    CheckConstraint("kind IN ('health', 'third_party_ai')", name="ck_consent_events_kind"),
    CheckConstraint(
        "action IN ('granted', 'declined', 'withdrawn')", name="ck_consent_events_action"
    ),
)

health_consents = Table(
    "health_consents",
    metadata,
    Column("profile_id", ForeignKey(profiles.c.id, ondelete="CASCADE"), primary_key=True),
    Column("version", String, nullable=False),
    Column("accepted_at", DateTime(timezone=True), nullable=False),
)
# nnkienn: gắn vòng đời sở thích đã xác nhận với lần đồng ý xử lý dữ liệu
user_memory = Table(
    "user_memory", metadata,
    Column("profile_id", ForeignKey(health_consents.c.profile_id, ondelete="CASCADE"),
           primary_key=True),
    Column("kind", String(20), primary_key=True),
    Column("value", String(100), nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
    CheckConstraint("kind IN ('spice', 'usual_dish', 'workout_time')", name="ck_user_memory_kind"),
)
# nnkienn: lưu lựa chọn bắt đầu riêng với phiên bản thông số thể chất
health_profiles = Table(
    "health_profiles",
    metadata,
    Column("profile_id", ForeignKey(profiles.c.id, ondelete="CASCADE"), primary_key=True),
    Column("revision", Uuid, nullable=False),
    Column("details", JSONB, nullable=False),
    Column("starting_goal", String(16), server_default="pending"),
    Column("first_meal_started_at", DateTime(timezone=True)),
    CheckConstraint(
        "starting_goal IN ('pending', 'meal', 'training')", name="ck_health_profiles_starting_goal",
    ),
)

# nnkienn: lưu lựa chọn của chính chủ và phiên bản thông báo đã đọc
third_party_ai_consents = Table(
    "third_party_ai_consents", metadata,
    Column("profile_id", ForeignKey(profiles.c.id, ondelete="CASCADE"), primary_key=True),
    Column("notice", String, nullable=False),
    Column("allowed", Boolean, nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
)

# nnkienn: mỗi hồ sơ và phiên bản dữ liệu có một kết quả xét cho mỗi tuần
calorie_adjustments = Table(
    "calorie_adjustments", metadata,
    Column("profile_id", ForeignKey(profiles.c.id, ondelete="CASCADE"), primary_key=True),
    Column("profile_revision", Uuid, primary_key=True),
    Column("day", Date, primary_key=True),
    Column("action", String, nullable=False),
    Column("new_calories", Integer, nullable=False),
    Column("weekly_change_pct", Float),
    Column("reason", String, nullable=False),
)

# nnkienn: đăng ký theo trình duyệt và chống gửi trùng mỗi ngày địa phương
push_subscriptions = Table(
    "push_subscriptions", metadata,
    Column("id", Uuid, primary_key=True),
    Column("profile_id", ForeignKey(profiles.c.id, ondelete="CASCADE"), nullable=False, index=True),
    Column("endpoint", String(2048), nullable=False, unique=True),
    Column("p256dh", String(90), nullable=False),
    Column("auth", String(24), nullable=False),
    Column("last_sent_day", Date),
)
# nnkienn: một máy nhận cho mỗi hồ sơ và dấu giữ chỗ khi máy đặt lịch cục bộ
notification_preferences = Table(
    "notification_preferences", metadata,
    Column("profile_id", ForeignKey(profiles.c.id, ondelete="CASCADE"), primary_key=True),
    Column("session_id", ForeignKey("auth_sessions.id", ondelete="SET NULL")),
    Column("subscription_id", ForeignKey(push_subscriptions.c.id, ondelete="SET NULL"),
           unique=True),
    Column("mobile", Boolean, nullable=False, server_default="false"),
    Column("revision", Integer, nullable=False, server_default="0"),
    Column("options", JSONB, nullable=False, server_default="{}"),
    Column("paused_until", DateTime(timezone=True)),
    Column("last_day", Date),
    Column("story_day", Date),
    Column("story_key", String(48)),
    Column("local_at", DateTime(timezone=True)),
    Column("local_day", Date),
    Column("local_story", String(48)),
    Column("last_checkin_day", Date),
    Column("local_checkin_at", DateTime(timezone=True)),
    Column("local_checkin_day", Date),
    Column("read_inbox_ids", JSONB, nullable=False, server_default=text("'[]'::jsonb")),
)
screenings = Table(
    "screenings",
    metadata,
    Column("id", Uuid, primary_key=True),
    Column("profile_id", ForeignKey(profiles.c.id, ondelete="CASCADE"), nullable=False),
    Column("answers", JSONB, nullable=False),
    Column("result", String, nullable=False),
    Column("advice", String, nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Index("ix_screenings_profile_created_at", "profile_id", "created_at"),
)
plans = Table(
    "plans",
    metadata,
    Column("id", Uuid, primary_key=True),
    Column("profile_id", ForeignKey(profiles.c.id, ondelete="CASCADE"), nullable=False),
    Column("profile_revision", Uuid, nullable=False),
    Column("screening_id", ForeignKey(screenings.c.id, ondelete="CASCADE"), nullable=False),
    Column("week_start", Date, nullable=False),
    Column("revision", Integer, nullable=False, server_default="0"),
    UniqueConstraint(
        "profile_id",
        "week_start",
        "profile_revision",
        "screening_id",
        name="uq_plans_profile_week_revision_screening",
    ),
)
plan_sessions = Table(
    "plan_sessions",
    metadata,
    Column("id", Uuid, primary_key=True),
    Column("plan_id", ForeignKey(plans.c.id, ondelete="CASCADE"), nullable=False),
    Column("day", Date, nullable=False),
    UniqueConstraint("plan_id", "day", name="uq_plan_sessions_day"),
)
plan_items = Table(
    "plan_items",
    metadata,
    Column("session_id", ForeignKey(plan_sessions.c.id, ondelete="CASCADE"), primary_key=True),
    Column("position", Integer, primary_key=True),
    Column("exercise_id", ForeignKey(exercises.c.id)),
    Column("pattern", String, nullable=False),
    Column("explanation", String, nullable=False),
    Column("prescription", JSONB),
    Column("load_reason", String),
)

# nnkienn: nhật ký bám vào đúng buổi và đi theo vòng đời lộ trình
workout_logs = Table(
    "workout_logs",
    metadata,
    Column("plan_id", Uuid, primary_key=True),
    Column("day", Date, primary_key=True),
    Column("details", JSONB, nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
    ForeignKeyConstraint(
        ["plan_id", "day"], [plan_sessions.c.plan_id, plan_sessions.c.day], ondelete="CASCADE",
    ),
)
