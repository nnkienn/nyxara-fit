from sqlalchemy import (
    CheckConstraint,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    Table,
    Uuid,
)

from app.domain.tracking import MAX_WATER_ENTRY_ML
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
