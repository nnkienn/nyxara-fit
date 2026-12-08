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

# nnkienn: số gram một đơn vị (chén, quả…) theo lần xác nhận gần nhất của hồ sơ
meal_portions = Table(
    "meal_portions",
    Base.metadata,
    Column("profile_id", Uuid, ForeignKey(profiles.c.id, ondelete="CASCADE"), primary_key=True),
    Column("food_id", Text, primary_key=True),
    Column("unit", Text, primary_key=True),
    Column("grams", Numeric(8, 3), nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
    CheckConstraint("grams > 0 AND grams <= 3000", name="ck_meal_portions_grams"),
)
