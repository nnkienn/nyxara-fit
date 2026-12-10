"""Kho công thức món Việt nạp từ fixture."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import ARRAY, JSONB

revision = "0021_dish_catalog"
down_revision = "0020_meal_client_id"


# nnkienn: lưu công thức và khẩu phần chuẩn để backend tính dinh dưỡng
def upgrade() -> None:
    op.create_table(
        "dishes",
        sa.Column("id", sa.Text(), primary_key=True),
        sa.Column("name_vi", sa.Text(), nullable=False),
        sa.Column("aliases", ARRAY(sa.Text()), nullable=False),
        sa.Column("ingredients", JSONB(), nullable=False),
        sa.Column("portions", JSONB(), nullable=False),
        sa.Column("options", JSONB(), nullable=False),
        sa.Column("suggestible", sa.Boolean(), nullable=False),
        sa.Column("steps", ARRAY(sa.Text()), nullable=False),
        sa.Column("source", sa.Text(), nullable=False),
    )


# nnkienn: bỏ bảng kho công thức khi hạ schema
def downgrade() -> None:
    op.drop_table("dishes")
