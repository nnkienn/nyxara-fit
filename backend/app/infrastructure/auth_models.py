from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Table,
    Uuid,
)

from app.domain.auth import Account, AuthSession, Challenge, Profile, RefreshToken
from app.infrastructure.database import Base

metadata = Base.metadata

users = Table(
    "users",
    metadata,
    Column("id", Uuid, primary_key=True),
    Column("email", String(254), unique=True),
    Column("password_hash", String),
    Column("role", String, nullable=False),
    Column("email_verified", Boolean, nullable=False),
    CheckConstraint("role IN ('user', 'admin')", name="ck_users_role"),
)

profiles = Table(
    "profiles",
    metadata,
    Column("id", Uuid, primary_key=True),
    Column("user_id", ForeignKey(users.c.id, ondelete="CASCADE"), nullable=False, unique=True),
    Column("ui_mode", String, nullable=False),
    CheckConstraint("ui_mode IN ('simple', 'standard')", name="ck_profiles_ui_mode"),
)

households = Table(
    "households",
    metadata,
    Column("id", Uuid, primary_key=True),
    Column(
        "manager_user_id", ForeignKey(users.c.id, ondelete="CASCADE"), nullable=False, index=True
    ),
)

household_members = Table(
    "household_members",
    metadata,
    Column("household_id", ForeignKey(households.c.id, ondelete="CASCADE"), primary_key=True),
    Column("user_id", ForeignKey(users.c.id, ondelete="CASCADE"), primary_key=True),
)

auth_sessions = Table(
    "auth_sessions",
    metadata,
    Column("id", Uuid, primary_key=True),
    Column("user_id", ForeignKey(users.c.id, ondelete="CASCADE"), nullable=False, index=True),
    Column("expires_at", DateTime(timezone=True), nullable=False),
    Column("revoked_at", DateTime(timezone=True)),
)

refresh_tokens = Table(
    "auth_refresh_tokens",
    metadata,
    Column("digest", String(64), primary_key=True),
    Column(
        "session_id", ForeignKey(auth_sessions.c.id, ondelete="CASCADE"), nullable=False, index=True
    ),
    Column("used_at", DateTime(timezone=True)),
)

challenges = Table(
    "auth_challenges",
    metadata,
    Column("id", Uuid, primary_key=True),
    Column("user_id", ForeignKey(users.c.id, ondelete="CASCADE"), nullable=False),
    Column("purpose", String, nullable=False),
    Column("digest", String(64), nullable=False, unique=True),
    Column("expires_at", DateTime(timezone=True), nullable=False),
    Column("pending_password_hash", String),
    Column("attempts", Integer, nullable=False),
    Column("used_at", DateTime(timezone=True)),
    CheckConstraint(
        "purpose IN ('verify_email', 'reset_password')", name="ck_auth_challenges_purpose"
    ),
    CheckConstraint("attempts BETWEEN 0 AND 5", name="ck_auth_challenges_attempts"),
    Index("ix_auth_challenges_user_purpose", "user_id", "purpose"),
)

Base.registry.map_imperatively(Account, users)
Base.registry.map_imperatively(Profile, profiles)
Base.registry.map_imperatively(AuthSession, auth_sessions)
Base.registry.map_imperatively(RefreshToken, refresh_tokens)
Base.registry.map_imperatively(Challenge, challenges)
