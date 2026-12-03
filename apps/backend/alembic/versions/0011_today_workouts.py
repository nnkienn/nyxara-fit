import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0011_today_workouts"
down_revision = "0010_auth_passkeys"


# nnkienn: lưu nhật ký theo buổi của lộ trình và xóa cùng hồ sơ
def upgrade() -> None:
    op.create_table(
        "workout_logs",
        sa.Column("plan_id", sa.Uuid(), primary_key=True),
        sa.Column("day", sa.Date(), primary_key=True),
        sa.Column("details", JSONB(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["plan_id", "day"], ["plan_sessions.plan_id", "plan_sessions.day"], ondelete="CASCADE",
        ),
    )


# nnkienn: gỡ nhật ký buổi tập khi hạ schema
def downgrade() -> None:
    op.drop_table("workout_logs")
