"""Nhớ số gram mỗi đơn vị (chén, quả, ly…) mà từng hồ sơ đã xác nhận."""

import sqlalchemy as sa
from alembic import op

revision = "0018_meal_portions"
down_revision = "0017_meal_type"


# nnkienn: khẩu phần riêng theo hồ sơ, xóa theo hồ sơ
def upgrade() -> None:
    op.create_table(
        "meal_portions",
        sa.Column("profile_id", sa.Uuid(), sa.ForeignKey("profiles.id", ondelete="CASCADE"),
                  primary_key=True),
        sa.Column("food_id", sa.Text(), primary_key=True),
        sa.Column("unit", sa.Text(), primary_key=True),
        sa.Column("grams", sa.Numeric(8, 3), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("grams > 0 AND grams <= 3000", name="ck_meal_portions_grams"),
    )


# nnkienn: bỏ bộ nhớ khẩu phần khi hạ schema
def downgrade() -> None:
    op.drop_table("meal_portions")
