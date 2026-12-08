from sqlalchemy import (
    CheckConstraint,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Table,
    Text,
    Uuid,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB

from app.infrastructure.adapters.auth.models import profiles
from app.infrastructure.database import Base

# nnkienn: lưu giá trị từng món tại lúc lập nháp để dữ liệu nguồn đổi không làm đổi nhật ký
meal_logs = Table(
    "meal_logs",
    Base.metadata,
    Column("id", Uuid, primary_key=True),
    Column("profile_id", Uuid, ForeignKey(profiles.c.id, ondelete="CASCADE"), nullable=False),
    Column("day", Date, nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("confirmed_at", DateTime(timezone=True)),
    Column("items", JSONB, nullable=False),
    Column("calories", Integer, nullable=False),
    Column("macros", JSONB, nullable=False, server_default=text("'{}'::jsonb")),
    Column("meal_type", Text),
    CheckConstraint("calories >= 0", name="ck_meal_logs_calories"),
    CheckConstraint(
        "meal_type IN ('breakfast', 'lunch', 'dinner', 'snack')", name="ck_meal_logs_meal_type",
    ),
    Index("ix_meal_logs_profile_day", "profile_id", "day"),
)
