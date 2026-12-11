"""Cây thói quen: ngày hồ sơ đã tưới cây sau khi xong đủ việc trong ngày."""

import sqlalchemy as sa
from alembic import op

revision = "0023_habit_waterings"
down_revision = "0022_nutrition_estimates"


# nnkienn: cây thói quen — một lần tưới mỗi ngày, xóa theo hồ sơ
def upgrade() -> None:
    op.create_table(
        "habit_waterings",
        sa.Column("profile_id", sa.Uuid(), sa.ForeignKey("profiles.id", ondelete="CASCADE"),
                  primary_key=True),
        sa.Column("day", sa.Date(), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )


# nnkienn: bỏ lịch sử tưới khi hạ schema
def downgrade() -> None:
    op.drop_table("habit_waterings")
