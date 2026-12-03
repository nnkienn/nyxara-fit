import sqlalchemy as sa
from alembic import op

revision = "0008_managed_login"
down_revision = "0007_account_security"


# nnkienn: đặt tên hồ sơ gia đình và lưu hai dạng bằng chứng đăng nhập dùng một lần
def upgrade() -> None:
    op.add_column("profiles", sa.Column("display_name", sa.String(80)))
    op.create_table(
        "auth_managed_invites",
        sa.Column(
            "user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
        ),
        sa.Column("code_digest", sa.String(64), nullable=False, unique=True),
        sa.Column("qr_digest", sa.String(64), nullable=False, unique=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_auth_managed_invites_expires_at", "auth_managed_invites", ["expires_at"])


# nnkienn: gỡ mã ghép hồ sơ và tên hiển thị khi rollback
def downgrade() -> None:
    op.drop_table("auth_managed_invites")
    op.drop_column("profiles", "display_name")
