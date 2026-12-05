"""Lưu macro theo dữ liệu nguồn tại thời điểm ghi bữa."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0016_meal_macros"
down_revision = "0015_adaptive_coach"


# nnkienn: bữa đã lưu từ trước giữ macro chưa biết
def upgrade() -> None:
    op.add_column(
        "meal_logs",
        sa.Column("macros", JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")),
    )


# nnkienn: bỏ tổng macro của bữa khi hạ schema
def downgrade() -> None:
    op.drop_column("meal_logs", "macros")
