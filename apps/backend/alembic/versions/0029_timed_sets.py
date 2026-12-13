"""Lưu đơn vị theo thời gian trong kho bài tập."""

import sqlalchemy as sa
from alembic import op

revision = "0029_timed_sets"
down_revision = "0028_personal_recipes"


# nnkienn: cập nhật kho đã nạp, giữ nguyên các hiệp lịch sử trong JSONB
def upgrade() -> None:
    op.add_column("exercises", sa.Column("timed", sa.Boolean(), nullable=False,
                                         server_default=sa.false()))
    op.execute("""
        UPDATE exercises SET timed = true WHERE id IN (
            'forearm-plank', 'side-plank-knees', 'stationary-march', 'supported-single-leg',
            'semi-tandem', 'easy-walk', 'seated-march'
        )
    """)


# nnkienn: chỉ gỡ cờ đơn vị khỏi kho bài tập
def downgrade() -> None:
    op.drop_column("exercises", "timed")
