import sqlalchemy as sa
from alembic import op

revision = "0006_auth_totp"
down_revision = "0005_session_activity"


# nnkienn: lưu yếu tố TOTP mã hóa, mã dự phòng băm và trạng thái xác thực của phiên
def upgrade() -> None:
    op.add_column(
        "auth_sessions",
        sa.Column("mfa_verified", sa.Boolean(), nullable=False, server_default="false"),
    )
    op.drop_constraint("ck_auth_challenges_purpose", "auth_challenges", type_="check")
    op.create_check_constraint(
        "ck_auth_challenges_purpose",
        "auth_challenges",
        "purpose IN ('verify_email', 'reset_password', 'mfa_login')",
    )
    op.create_table(
        "auth_totp_factors",
        sa.Column(
            "user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
        ),
        sa.Column("encrypted_secret", sa.String(), nullable=False),
        sa.Column(
            "setup_session_id", sa.Uuid(), sa.ForeignKey("auth_sessions.id", ondelete="CASCADE")
        ),
        sa.Column("setup_expires_at", sa.DateTime(timezone=True)),
        sa.Column("last_step", sa.Integer()),
        sa.CheckConstraint(
            "(last_step IS NULL AND setup_session_id IS NOT NULL AND setup_expires_at IS NOT NULL) "
            "OR (last_step IS NOT NULL AND setup_session_id IS NULL AND setup_expires_at IS NULL)",
            name="ck_auth_totp_factor_state",
        ),
    )
    op.create_table(
        "auth_recovery_codes",
        sa.Column(
            "user_id",
            sa.Uuid(),
            sa.ForeignKey("auth_totp_factors.user_id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("digest", sa.String(64), primary_key=True),
    )


# nnkienn: gỡ các bằng chứng 2FA trước khi khôi phục schema cũ
def downgrade() -> None:
    op.drop_table("auth_recovery_codes")
    op.drop_table("auth_totp_factors")
    op.execute("DELETE FROM auth_challenges WHERE purpose = 'mfa_login'")
    op.drop_constraint("ck_auth_challenges_purpose", "auth_challenges", type_="check")
    op.create_check_constraint(
        "ck_auth_challenges_purpose",
        "auth_challenges",
        "purpose IN ('verify_email', 'reset_password')",
    )
    op.drop_column("auth_sessions", "mfa_verified")
