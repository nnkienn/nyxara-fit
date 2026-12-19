from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    String,
    Table,
    Text,
    UniqueConstraint,
    Uuid,
    text,
)

from app.domain.auth.accounts import (
    Account,
    AuthSession,
    Challenge,
    Profile,
    RefreshToken,
    TotpFactor,
)
from app.domain.auth.passkeys import Passkey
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
    Column("pro_until", DateTime(timezone=True)),
    Column("trial_used_at", DateTime(timezone=True)),
    Column("invite_code", Uuid, nullable=False, unique=True,
           server_default=text("gen_random_uuid()")),
    Column("rewarded_invites", Integer, nullable=False, server_default="0"),
    CheckConstraint(
        "role IN ('user', 'admin', 'content_admin', 'privacy_admin')", name="ck_users_role"
    ),
)

referrals = Table(
    "referrals",
    metadata,
    Column("invitee_id", ForeignKey(users.c.id, ondelete="CASCADE"), primary_key=True),
    Column("inviter_id", ForeignKey(users.c.id, ondelete="CASCADE"), nullable=False),
    Column("rewarded_at", DateTime(timezone=True)),
    CheckConstraint("invitee_id <> inviter_id", name="ck_referrals_distinct"),
)

profiles = Table(
    "profiles",
    metadata,
    Column("id", Uuid, primary_key=True),
    Column("user_id", ForeignKey(users.c.id, ondelete="CASCADE"), nullable=False, unique=True),
    Column("ui_mode", String, nullable=False),
    Column("display_name", String(80)),
    Column("locale", String(8), nullable=False, server_default="vi"),
    CheckConstraint("ui_mode IN ('simple', 'standard')", name="ck_profiles_ui_mode"),
    CheckConstraint("locale IN ('vi', 'en')", name="ck_profiles_locale"),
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
    Column("device_name", String(64)),
    Column("created_at", DateTime(timezone=True)),
    Column("last_seen_at", DateTime(timezone=True)),
    Column("mfa_verified", Boolean, nullable=False, server_default="false"),
    Column("device_digest", String(64)),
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
    Column("target_email", String(254)),
    Column("attempts", Integer, nullable=False),
    Column("used_at", DateTime(timezone=True)),
    CheckConstraint(
        "purpose IN ('verify_email', 'reset_password', 'mfa_login', 'change_email')",
        name="ck_auth_challenges_purpose",
    ),
    CheckConstraint("attempts BETWEEN 0 AND 5", name="ck_auth_challenges_attempts"),
    Index("ix_auth_challenges_user_purpose", "user_id", "purpose"),
)

auth_events = Table(
    "auth_events",
    metadata,
    Column("id", Uuid, primary_key=True),
    Column("user_id", ForeignKey(users.c.id, ondelete="CASCADE"), nullable=False),
    Column("kind", String(40), nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("ip_prefix", String(64)),
    Column("device_name", String(64)),
    Index("ix_auth_events_user_created", "user_id", "created_at"),
)

totp_factors = Table(
    "auth_totp_factors",
    metadata,
    Column("user_id", ForeignKey(users.c.id, ondelete="CASCADE"), primary_key=True),
    Column("encrypted_secret", String, nullable=False),
    Column("setup_session_id", ForeignKey(auth_sessions.c.id, ondelete="CASCADE")),
    Column("setup_expires_at", DateTime(timezone=True)),
    Column("last_step", Integer),
    CheckConstraint(
        "(last_step IS NULL AND setup_session_id IS NOT NULL AND setup_expires_at IS NOT NULL) "
        "OR (last_step IS NOT NULL AND setup_session_id IS NULL AND setup_expires_at IS NULL)",
        name="ck_auth_totp_factor_state",
    ),
)

recovery_codes = Table(
    "auth_recovery_codes",
    metadata,
    Column("user_id", ForeignKey(totp_factors.c.user_id, ondelete="CASCADE"), primary_key=True),
    Column("digest", String(64), primary_key=True),
)

managed_invites = Table(
    "auth_managed_invites",
    metadata,
    Column("user_id", ForeignKey(users.c.id, ondelete="CASCADE"), primary_key=True),
    Column("code_digest", String(64), nullable=False, unique=True),
    Column("qr_digest", String(64), nullable=False, unique=True),
    Column("expires_at", DateTime(timezone=True), nullable=False, index=True),
)

auth_identities = Table(
    "auth_identities",
    metadata,
    Column("provider", String(12), primary_key=True),
    Column("subject", String(255), primary_key=True),
    Column("user_id", ForeignKey(users.c.id, ondelete="CASCADE"), nullable=False),
    Column("client_id", String(255), nullable=False),
    Column("encrypted_refresh", Text),
    UniqueConstraint("user_id", "provider", name="uq_auth_identity_user_provider"),
    CheckConstraint(
        "provider IN ('google', 'apple', 'facebook')", name="ck_auth_identity_provider"
    ),
)

oauth_deletion_requests = Table(
    "oauth_deletion_requests",
    metadata,
    Column("confirmation_code", String(64), primary_key=True),
    Column("provider", String(12), nullable=False),
    Column("status", String(16), nullable=False),
    Column("requested_at", DateTime(timezone=True), nullable=False),
    Column("completed_at", DateTime(timezone=True), nullable=False),
    CheckConstraint(
        "provider IN ('google', 'apple', 'facebook')", name="ck_oauth_deletion_provider"
    ),
    CheckConstraint("status IN ('completed', 'not_found')", name="ck_oauth_deletion_status"),
)

auth_passkeys = Table(
    "auth_passkeys",
    metadata,
    Column("id", Uuid, primary_key=True),
    Column("user_id", ForeignKey(users.c.id, ondelete="CASCADE"), nullable=False, index=True),
    Column("credential_id", LargeBinary, nullable=False, unique=True),
    Column("public_key", LargeBinary, nullable=False),
    Column("sign_count", BigInteger, nullable=False),
    Column("name", String(80), nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("last_used_at", DateTime(timezone=True)),
)

Base.registry.map_imperatively(Account, users)
Base.registry.map_imperatively(Profile, profiles)
Base.registry.map_imperatively(AuthSession, auth_sessions)
Base.registry.map_imperatively(RefreshToken, refresh_tokens)
Base.registry.map_imperatively(Challenge, challenges)
Base.registry.map_imperatively(TotpFactor, totp_factors)
Base.registry.map_imperatively(Passkey, auth_passkeys)
