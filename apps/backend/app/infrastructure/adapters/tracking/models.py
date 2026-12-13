from sqlalchemy import (
    CheckConstraint,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Table,
    Uuid,
)

from app.domain.tracking import MAX_ACTIVITY_MINUTES, MAX_WATER_ENTRY_ML
from app.infrastructure.adapters.auth.models import profiles
from app.infrastructure.database import Base

# nnkienn: khóa theo hồ sơ và mã do client cấp để lần gửi lại giữ đúng bản ghi
water_logs = Table(
    "water_logs",
    Base.metadata,
    Column("profile_id", ForeignKey(profiles.c.id, ondelete="CASCADE"), primary_key=True),
    Column("id", Uuid, primary_key=True),
    Column("day", Date, nullable=False),
    Column("amount_ml", Integer, nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
    CheckConstraint(f"amount_ml BETWEEN 1 AND {MAX_WATER_ENTRY_ML}", name="ck_water_logs_amount"),
    Index("ix_water_logs_profile_day", "profile_id", "day", "created_at", "id"),
)

# nnkienn: mỗi hồ sơ có một số cân có thể chỉnh sửa cho mỗi ngày
weigh_ins = Table(
    "weigh_ins",
    Base.metadata,
    Column("profile_id", ForeignKey(profiles.c.id, ondelete="CASCADE"), primary_key=True),
    Column("day", Date, primary_key=True),
    Column("weight_kg", Numeric(5, 2), nullable=False),
    CheckConstraint("weight_kg BETWEEN 30 AND 250", name="ck_weigh_ins_weight"),
)

# nnkienn: cây thói quen — mỗi hồ sơ tưới tối đa một lần mỗi ngày địa phương
habit_waterings = Table(
    "habit_waterings",
    Base.metadata,
    Column("profile_id", ForeignKey(profiles.c.id, ondelete="CASCADE"), primary_key=True),
    Column("day", Date, primary_key=True),
    Column("created_at", DateTime(timezone=True), nullable=False),
)

# nnkienn: lưu vận động tự do riêng với buổi theo lộ trình
activity_logs = Table(
    "activity_logs",
    Base.metadata,
    Column("profile_id", ForeignKey(profiles.c.id, ondelete="CASCADE"), primary_key=True),
    Column("id", Uuid, primary_key=True),
    Column("day", Date, nullable=False),
    Column("kind", String, nullable=False),
    Column("minutes", Integer, nullable=False),
    Column("intensity", String),
    Column("name", String(60)),
    Column("created_at", DateTime(timezone=True), nullable=False),
    CheckConstraint(f"minutes BETWEEN 1 AND {MAX_ACTIVITY_MINUTES}", name="ck_activity_minutes"),
    CheckConstraint(
        "kind IN ('walking','running','cycling','dancing','swimming','pickleball','other')"
        " AND (kind = 'other') = (name IS NOT NULL)"
        " AND (name IS NULL OR btrim(name) <> '')", name="ck_activity_kind",
    ),
    CheckConstraint(
        "(intensity IS NOT NULL OR kind IN ('pickleball','other'))"
        " AND intensity IN ('light','moderate','vigorous')", name="ck_activity_intensity",
    ),
    Index("ix_activity_logs_profile_day", "profile_id", "day", "created_at"),
)

# nnkienn: một ngày địa phương duy nhất cho mỗi hồ sơ
active_days = Table(
    "active_days", Base.metadata,
    Column("profile_id", ForeignKey(profiles.c.id, ondelete="CASCADE"), primary_key=True),
    Column("day", Date, primary_key=True),
)

# nnkienn: chỉ lưu loại sự kiện và thời điểm
product_events = Table(
    "product_events", Base.metadata,
    Column("id", Uuid, primary_key=True),
    Column("profile_id", ForeignKey(profiles.c.id, ondelete="CASCADE"), nullable=False),
    Column("kind", String, nullable=False),
    Column("day", Date, nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
    CheckConstraint("kind IN ('card_shared', 'invite_sent')", name="ck_product_events_kind"),
    Index("ix_product_events_profile_day", "profile_id", "day"),
)
