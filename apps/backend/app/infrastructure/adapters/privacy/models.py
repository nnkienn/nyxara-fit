from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    Index,
    String,
    Table,
    Uuid,
)

from app.infrastructure.database import Base

metadata = Base.metadata

# nnkienn: nhật ký thao tác quản trị chỉ ghi thêm, không khoá ngoại để giữ sau khi xoá tài khoản
admin_audit_events = Table(
    "admin_audit_events",
    metadata,
    Column("id", Uuid, primary_key=True),
    Column("actor_user_id", Uuid, nullable=False),
    Column("actor_role", String(24), nullable=False),
    Column("action", String(40), nullable=False),
    Column("target_kind", String(40), nullable=False),
    Column("target_id", String(128), nullable=False),
    Column("occurred_at", DateTime(timezone=True), nullable=False),
    CheckConstraint(
        "actor_role IN ('admin', 'content_admin', 'privacy_admin')",
        name="ck_admin_audit_events_actor_role",
    ),
    CheckConstraint(
        "action IN ('review_video', 'review_dish', 'create_privacy_request', "
        "'update_privacy_request', 'lookup_consent_evidence')",
        name="ck_admin_audit_events_action",
    ),
    Index("ix_admin_audit_events_occurred_at", "occurred_at"),
)

# nnkienn: hàng chờ yêu cầu quyền riêng tư không có ghi chú tự do để tránh chép dữ liệu sức khoẻ
privacy_requests = Table(
    "privacy_requests",
    metadata,
    Column("id", Uuid, primary_key=True),
    Column("received_at", DateTime(timezone=True), nullable=False),
    Column("channel", String(16), nullable=False),
    Column("kind", String(24), nullable=False),
    Column("profile_id", Uuid, nullable=True),
    Column("identity_verified", Boolean, nullable=False, server_default="false"),
    Column("respond_by", DateTime(timezone=True), nullable=False),
    Column("complete_by", DateTime(timezone=True), nullable=False),
    Column("status", String(24), nullable=False),
    Column("closed_at", DateTime(timezone=True), nullable=True),
    Column("handled_by", Uuid, nullable=True),
    CheckConstraint(
        "channel IN ('email', 'in_app', 'other')",
        name="ck_privacy_requests_channel",
    ),
    CheckConstraint(
        "kind IN ('access', 'correction', 'deletion', 'withdrawal', 'restriction', "
        "'objection', 'complaint', 'other')",
        name="ck_privacy_requests_kind",
    ),
    CheckConstraint(
        "status IN ('open', 'waiting_identity', 'in_progress', 'done', 'rejected')",
        name="ck_privacy_requests_status",
    ),
    Index("ix_privacy_requests_status_complete_by", "status", "complete_by"),
)
