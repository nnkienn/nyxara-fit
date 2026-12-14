"""Lưu lựa chọn bắt đầu và mốc đo tới bữa đầu."""

import sqlalchemy as sa
from alembic import op

revision = "0032_starting_goal"
down_revision = "0031_user_memory"


# nnkienn: chỉ hồ sơ mới cần qua màn chọn
def upgrade() -> None:
    op.add_column("health_profiles", sa.Column("starting_goal", sa.String(16)))
    op.alter_column("health_profiles", "starting_goal", server_default="pending")
    op.add_column("health_profiles", sa.Column("first_meal_started_at", sa.DateTime(timezone=True)))
    op.create_check_constraint(
        "ck_health_profiles_starting_goal", "health_profiles",
        "starting_goal IN ('pending', 'meal', 'training')",
    )


# nnkienn: dọn các cột và ràng buộc của lựa chọn bắt đầu
def downgrade() -> None:
    op.drop_constraint("ck_health_profiles_starting_goal", "health_profiles", type_="check")
    op.drop_column("health_profiles", "first_meal_started_at")
    op.drop_column("health_profiles", "starting_goal")
