"""Mở rộng nhà cung cấp OAuth sang Facebook và lưu mã tra cứu yêu cầu xóa dữ liệu."""

import sqlalchemy as sa
from alembic import op

revision = "0034_oauth_compliance"
down_revision = "0033_reminders"


# nnkienn: cho phép liên kết Facebook và lưu mã xác nhận xóa dữ liệu không chứa thông tin cá nhân
def upgrade() -> None:
    op.drop_constraint("ck_auth_identity_provider", "auth_identities", type_="check")
    op.create_check_constraint(
        "ck_auth_identity_provider",
        "auth_identities",
        "provider IN ('google', 'apple', 'facebook')",
    )
    op.create_table(
        "oauth_deletion_requests",
        sa.Column("confirmation_code", sa.String(64), primary_key=True),
        sa.Column("provider", sa.String(12), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("requested_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "provider IN ('google', 'apple', 'facebook')",
            name="ck_oauth_deletion_provider",
        ),
        sa.CheckConstraint(
            "status IN ('completed', 'not_found')",
            name="ck_oauth_deletion_status",
        ),
    )


# nnkienn: thu hồi bảng tra cứu xóa dữ liệu và đưa danh sách nhà cung cấp về trước đó
def downgrade() -> None:
    op.drop_table("oauth_deletion_requests")
    op.drop_constraint("ck_auth_identity_provider", "auth_identities", type_="check")
    op.create_check_constraint(
        "ck_auth_identity_provider",
        "auth_identities",
        "provider IN ('google', 'apple')",
    )
