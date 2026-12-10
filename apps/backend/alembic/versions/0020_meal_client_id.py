"""Chặn ghi trùng khi thiết bị gửi lại bữa ăn đã đồng bộ."""

import sqlalchemy as sa
from alembic import op

revision = "0020_meal_client_id"
down_revision = "0019_meal_rescue"


# nnkienn: mỗi mã do thiết bị sinh thuộc phạm vi một hồ sơ
def upgrade() -> None:
    op.add_column("meal_logs", sa.Column("client_id", sa.Uuid()))
    op.create_unique_constraint("uq_meal_logs_profile_client_id", "meal_logs",
                                ["profile_id", "client_id"])


# nnkienn: gỡ ràng buộc trước khi hạ cột mã thiết bị
def downgrade() -> None:
    op.drop_constraint("uq_meal_logs_profile_client_id", "meal_logs", type_="unique")
    op.drop_column("meal_logs", "client_id")
