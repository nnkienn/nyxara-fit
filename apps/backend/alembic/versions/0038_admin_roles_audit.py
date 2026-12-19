# nnkienn: tách vai trò quản trị, thêm nhật ký thao tác admin và hàng chờ yêu cầu quyền riêng tư
"""Mở rộng vai trò người dùng, tạo bảng admin_audit_events và privacy_requests."""

import sqlalchemy as sa
from alembic import op

revision = "0038_admin_roles_audit"
down_revision = "0037_consent_events"


# nnkienn: cập nhật ràng buộc vai trò và tạo hai bảng tuân thủ mới
def upgrade() -> None:
    op.drop_constraint("ck_users_role", "users", type_="check")
    op.create_check_constraint(
        "ck_users_role",
        "users",
        "role IN ('user', 'admin', 'content_admin', 'privacy_admin')",
    )

    op.create_table(
        "admin_audit_events",
        sa.Column("id", sa.Uuid, primary_key=True),
        sa.Column("actor_user_id", sa.Uuid, nullable=False),
        sa.Column("actor_role", sa.String(24), nullable=False),
        sa.Column("action", sa.String(40), nullable=False),
        sa.Column("target_kind", sa.String(40), nullable=False),
        sa.Column("target_id", sa.String(128), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "actor_role IN ('admin', 'content_admin', 'privacy_admin')",
            name="ck_admin_audit_events_actor_role",
        ),
        sa.CheckConstraint(
            "action IN ('review_video', 'review_dish', 'create_privacy_request', "
            "'update_privacy_request', 'lookup_consent_evidence')",
            name="ck_admin_audit_events_action",
        ),
    )
    op.create_index("ix_admin_audit_events_occurred_at", "admin_audit_events", ["occurred_at"])

    op.create_table(
        "privacy_requests",
        sa.Column("id", sa.Uuid, primary_key=True),
        sa.Column("received_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("channel", sa.String(16), nullable=False),
        sa.Column("kind", sa.String(24), nullable=False),
        sa.Column("profile_id", sa.Uuid, nullable=True),
        sa.Column(
            "identity_verified", sa.Boolean, nullable=False, server_default=sa.false()
        ),
        sa.Column("respond_by", sa.DateTime(timezone=True), nullable=False),
        sa.Column("complete_by", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.String(24), nullable=False),
        sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("handled_by", sa.Uuid, nullable=True),
        sa.CheckConstraint(
            "channel IN ('email', 'in_app', 'other')",
            name="ck_privacy_requests_channel",
        ),
        sa.CheckConstraint(
            "kind IN ('access', 'correction', 'deletion', 'withdrawal', 'restriction', "
            "'objection', 'complaint', 'other')",
            name="ck_privacy_requests_kind",
        ),
        sa.CheckConstraint(
            "status IN ('open', 'waiting_identity', 'in_progress', 'done', 'rejected')",
            name="ck_privacy_requests_status",
        ),
    )
    op.create_index(
        "ix_privacy_requests_status_complete_by", "privacy_requests", ["status", "complete_by"]
    )


# nnkienn: gỡ hai bảng mới và khôi phục ràng buộc vai trò cũ
def downgrade() -> None:
    op.drop_index("ix_privacy_requests_status_complete_by", table_name="privacy_requests")
    op.drop_table("privacy_requests")
    op.drop_index("ix_admin_audit_events_occurred_at", table_name="admin_audit_events")
    op.drop_table("admin_audit_events")
    op.drop_constraint("ck_users_role", "users", type_="check")
    op.create_check_constraint("ck_users_role", "users", "role IN ('user', 'admin')")
