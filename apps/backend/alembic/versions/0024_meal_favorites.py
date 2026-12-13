"""Món hay ăn của hồ sơ."""

import sqlalchemy as sa
from alembic import op

revision = "0024_meal_favorites"
down_revision = "0023_habit_waterings"


# nnkienn: mỗi dấu yêu thích đi cùng vòng đời của một bữa
def upgrade() -> None:
    op.create_table(
        "meal_favorites",
        sa.Column("meal_id", sa.Uuid(), sa.ForeignKey("meal_logs.id", ondelete="CASCADE"),
                  primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(),
                  nullable=False),
    )


# nnkienn: bỏ dấu yêu thích, giữ nguyên bữa
def downgrade() -> None:
    op.drop_table("meal_favorites")
