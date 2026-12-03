import sqlalchemy as sa
from alembic import op

revision = "0009_oauth_identities"
down_revision = "0008_managed_login"


# nnkienn: lưu danh tính bất biến theo nhà cung cấp và mã thu hồi Apple đã mã hóa
def upgrade() -> None:
    op.create_table(
        "auth_identities",
        sa.Column("provider", sa.String(12), primary_key=True),
        sa.Column("subject", sa.String(255), primary_key=True),
        sa.Column(
            "user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("client_id", sa.String(255), nullable=False),
        sa.Column("encrypted_refresh", sa.Text()),
        sa.UniqueConstraint("user_id", "provider", name="uq_auth_identity_user_provider"),
        sa.CheckConstraint("provider IN ('google', 'apple')", name="ck_auth_identity_provider"),
    )


# nnkienn: gỡ bảng liên kết nhà cung cấp khi rollback
def downgrade() -> None:
    op.drop_table("auth_identities")
