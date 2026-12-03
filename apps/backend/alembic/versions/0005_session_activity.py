import sqlalchemy as sa
from alembic import op

revision = "0005_session_activity"
down_revision = "0004_health_plans"


# nnkienn: bổ sung thông tin thiết bị và hoạt động cho quản lý phiên
def upgrade() -> None:
    op.add_column("auth_sessions", sa.Column("device_name", sa.String(64)))
    op.add_column("auth_sessions", sa.Column("created_at", sa.DateTime(timezone=True)))
    op.add_column("auth_sessions", sa.Column("last_seen_at", sa.DateTime(timezone=True)))


# nnkienn: rollback phần thông tin phiên được bổ sung
def downgrade() -> None:
    op.drop_column("auth_sessions", "last_seen_at")
    op.drop_column("auth_sessions", "created_at")
    op.drop_column("auth_sessions", "device_name")
