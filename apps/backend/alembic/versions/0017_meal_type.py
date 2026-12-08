"""Lưu loại bữa sáng, trưa, tối hoặc phụ cho bản ghi bữa ăn."""

import sqlalchemy as sa
from alembic import op

revision = "0017_meal_type"
down_revision = "0016_meal_macros"


# nnkienn: bữa đã lưu từ trước giữ loại bữa chưa phân loại
def upgrade() -> None:
    op.add_column("meal_logs", sa.Column("meal_type", sa.Text()))
    op.create_check_constraint(
        "ck_meal_logs_meal_type", "meal_logs",
        "meal_type IN ('breakfast', 'lunch', 'dinner', 'snack')",
    )


# nnkienn: bỏ loại bữa khi hạ schema
def downgrade() -> None:
    op.drop_constraint("ck_meal_logs_meal_type", "meal_logs", type_="check")
    op.drop_column("meal_logs", "meal_type")
