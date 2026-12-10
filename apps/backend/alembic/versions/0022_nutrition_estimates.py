"""Kho nguyên liệu USDA, bộ nhớ đệm và hàng chờ duyệt món."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

from app.infrastructure.adapters.meals.models import Vector

revision = "0022_nutrition_estimates"
down_revision = "0021_dish_catalog"


# nnkienn: nạp USDA và theo dõi xác nhận, giữ lượt hồ sơ ngoài kho chung
def upgrade() -> None:
    op.add_column("meal_logs", sa.Column("photo_first_changed", sa.Boolean()))
    op.create_table(
        "usda_foods",
        sa.Column("fdc_id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("release", sa.Text(), nullable=False),
        *(sa.Column(key, sa.Float()) for key in ("kcal", "protein_g", "fat_g", "carb_g")),
        sa.Column("embedding_model", sa.Text(), nullable=False),
        sa.Column("embedding", Vector(), nullable=False),
    )
    op.create_table(
        "dish_estimates", sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("name_key", sa.Text(), nullable=False, unique=True),
        sa.Column("data", JSONB(), nullable=False),
    )
    op.create_table(
        "dish_candidates",
        sa.Column("estimate_id", sa.Uuid(), sa.ForeignKey("dish_estimates.id"), primary_key=True),
        sa.Column("status", sa.Text(), nullable=False, server_default="pending"),
        sa.CheckConstraint("status IN ('pending', 'approved', 'rejected')",
                           name="ck_dish_candidates_status"),
    )
    op.create_table(
        "dish_candidate_votes",
        sa.Column(
            "estimate_id", sa.Uuid(),
            sa.ForeignKey("dish_candidates.estimate_id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("profile_id", sa.Uuid(), sa.ForeignKey("profiles.id", ondelete="CASCADE"),
                  primary_key=True),
        sa.Column("grams", sa.Float(), nullable=False),
    )


# nnkienn: gỡ bảng theo thứ tự phụ thuộc
def downgrade() -> None:
    op.execute("DELETE FROM dishes WHERE id LIKE 'approved-%'")
    op.drop_table("dish_candidate_votes")
    op.drop_table("dish_candidates")
    op.drop_table("dish_estimates")
    op.drop_table("usda_foods")
    op.drop_column("meal_logs", "photo_first_changed")
