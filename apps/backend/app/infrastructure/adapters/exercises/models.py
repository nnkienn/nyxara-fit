from sqlalchemy import Boolean, CheckConstraint, Column, ForeignKey, Integer, String, Table
from sqlalchemy.dialects.postgresql import ARRAY, JSONB

from app.infrastructure.database import Base

exercises = Table(
    "exercises",
    Base.metadata,
    Column("id", String, primary_key=True),
    Column("group", String, nullable=False),
    Column("name_vi", String, nullable=False),
    Column("pattern", String, nullable=False),
    Column("equipment", ARRAY(String), nullable=False),
    Column("timed", Boolean, nullable=False, server_default="false"),
    Column("level", Integer, nullable=False),
    Column("joint_load", JSONB, nullable=False),
    Column("settings", ARRAY(String), nullable=False),
    CheckConstraint("level BETWEEN 1 AND 3", name="ck_exercises_level"),
    CheckConstraint("\"group\" IN ('gym', 'home', 'gentle')", name="ck_exercises_group"),
)

exercise_guides = Table(
    "exercise_guides",
    Base.metadata,
    Column("exercise_id", ForeignKey(exercises.c.id, ondelete="CASCADE"), primary_key=True),
    Column("steps", ARRAY(String), nullable=False),
    Column("common_mistake", String, nullable=False),
    Column("image_url", String, nullable=False),
    Column("image_credit", JSONB),
    Column("video_url", String),
    Column("video_verified", Boolean, nullable=False),
    CheckConstraint("NOT video_verified OR video_url IS NOT NULL", name="ck_guides_video"),
)
