import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0012_meal_logs"
down_revision = "0011_today_workouts"


# nnkienn: thêm nhật ký món và tự xóa khi hồ sơ bị xóa
def upgrade() -> None:
    op.create_table(
        "meal_logs",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "profile_id", sa.Uuid(), sa.ForeignKey("profiles.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("confirmed_at", sa.DateTime(timezone=True)),
        sa.Column("items", JSONB(), nullable=False),
        sa.Column("calories", sa.Integer(), nullable=False),
        sa.CheckConstraint("calories >= 0", name="ck_meal_logs_calories"),
    )
    op.create_index("ix_meal_logs_profile_day", "meal_logs", ["profile_id", "day"])


# nnkienn: gỡ bảng nhật ký của phiên bản này
def downgrade() -> None:
    op.drop_table("meal_logs")
