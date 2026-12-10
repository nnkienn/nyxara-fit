"""Lưu lựa chọn hiện gợi ý món theo hồ sơ."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0019_meal_rescue"
down_revision = "0018_meal_portions"


# nnkienn: mỗi hồ sơ giữ lựa chọn và các món đã gợi ý gần đây
def upgrade() -> None:
    op.create_table(
        "meal_rescue_preferences",
        sa.Column("profile_id", sa.Uuid(), sa.ForeignKey("profiles.id", ondelete="CASCADE"),
                  primary_key=True),
        sa.Column("enabled", sa.Boolean(), nullable=False),
        sa.Column("hidden_on", sa.Date()),
        sa.Column("history", JSONB(), nullable=False),
    )


# nnkienn: bỏ bảng lựa chọn gợi ý món khi hạ schema
def downgrade() -> None:
    op.drop_table("meal_rescue_preferences")
