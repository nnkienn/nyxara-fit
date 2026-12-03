import sqlalchemy as sa
from alembic import op

revision = "0010_auth_passkeys"
down_revision = "0009_oauth_identities"


# nnkienn: lưu credential duy nhất và xóa cùng tài khoản
def upgrade() -> None:
    op.create_table(
        "auth_passkeys",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("credential_id", sa.LargeBinary(), nullable=False, unique=True),
        sa.Column("public_key", sa.LargeBinary(), nullable=False),
        sa.Column("sign_count", sa.BigInteger(), nullable=False),
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_used_at", sa.DateTime(timezone=True)),
    )
    op.create_index("ix_auth_passkeys_user_id", "auth_passkeys", ["user_id"])


# nnkienn: gỡ thông tin passkey khi rollback schema
def downgrade() -> None:
    op.drop_table("auth_passkeys")
