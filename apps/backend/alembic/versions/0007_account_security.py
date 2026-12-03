import sqlalchemy as sa
from alembic import op

revision = "0007_account_security"
down_revision = "0006_auth_totp"


# nnkienn: lưu nhật ký bảo mật, dấu thiết bị và địa chỉ đang chờ xác minh
def upgrade() -> None:
    op.add_column("auth_sessions", sa.Column("device_digest", sa.String(64)))
    op.add_column("auth_challenges", sa.Column("target_email", sa.String(254)))
    op.drop_constraint("ck_auth_challenges_purpose", "auth_challenges", type_="check")
    op.create_check_constraint(
        "ck_auth_challenges_purpose",
        "auth_challenges",
        "purpose IN ('verify_email', 'reset_password', 'mfa_login', 'change_email')",
    )
    op.create_table(
        "auth_events",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("kind", sa.String(40), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ip_prefix", sa.String(64)),
        sa.Column("device_name", sa.String(64)),
    )
    op.create_index("ix_auth_events_user_created", "auth_events", ["user_id", "created_at"])


# nnkienn: gỡ nhật ký và mã đổi email trước khi khôi phục lược đồ cũ
def downgrade() -> None:
    op.drop_table("auth_events")
    op.execute("DELETE FROM auth_challenges WHERE purpose = 'change_email'")
    op.drop_constraint("ck_auth_challenges_purpose", "auth_challenges", type_="check")
    op.create_check_constraint(
        "ck_auth_challenges_purpose",
        "auth_challenges",
        "purpose IN ('verify_email', 'reset_password', 'mfa_login')",
    )
    op.drop_column("auth_challenges", "target_email")
    op.drop_column("auth_sessions", "device_digest")
