"""Món nhà mình theo hồ sơ và nhãn nguyên liệu tại lúc lưu."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0028_personal_recipes"
down_revision = "0027_product_events"


# nnkienn: xoá cả công thức và nguyên liệu khi rút đồng ý
def upgrade() -> None:
    op.create_table(
        "personal_recipes",
        sa.Column("id", sa.Uuid, primary_key=True),
        sa.Column("profile_id", sa.Uuid, sa.ForeignKey("profiles.id", ondelete="CASCADE"),
                  nullable=False, index=True),
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("servings", sa.Integer, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("length(trim(name)) > 0 AND servings BETWEEN 1 AND 20"),
    )
    op.create_table(
        "personal_recipe_items",
        sa.Column("recipe_id", sa.Uuid, sa.ForeignKey("personal_recipes.id", ondelete="CASCADE"),
                  primary_key=True),
        sa.Column("position", sa.Integer, primary_key=True),
        sa.Column("item_id", sa.Uuid, nullable=False, unique=True),
        sa.Column("food_id", sa.Text),
        sa.Column("label", JSONB, nullable=False),
        sa.Column("grams", sa.Float),
        sa.Column("other_amount", sa.Float),
        sa.CheckConstraint("position BETWEEN 0 AND 29"),
        sa.CheckConstraint("num_nonnulls(grams, other_amount) = 1 AND "
                           "coalesce(grams, other_amount) > 0 AND "
                           "coalesce(grams, other_amount) <= 3000"),
    )


# nnkienn: gỡ bảng con trước công thức
def downgrade() -> None:
    op.drop_table("personal_recipe_items")
    op.drop_table("personal_recipes")
