from sqlalchemy import (
    Column,
    Date,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    String,
    Table,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.dialects.postgresql import JSONB

from app.infrastructure.adapters.auth.models import profiles
from app.infrastructure.adapters.exercises.models import exercises
from app.infrastructure.database import Base

metadata = Base.metadata

health_consents = Table(
    "health_consents",
    metadata,
    Column("profile_id", ForeignKey(profiles.c.id, ondelete="CASCADE"), primary_key=True),
    Column("version", String, nullable=False),
    Column("accepted_at", DateTime(timezone=True), nullable=False),
)
health_profiles = Table(
    "health_profiles",
    metadata,
    Column("profile_id", ForeignKey(profiles.c.id, ondelete="CASCADE"), primary_key=True),
    Column("revision", Uuid, nullable=False),
    Column("details", JSONB, nullable=False),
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
