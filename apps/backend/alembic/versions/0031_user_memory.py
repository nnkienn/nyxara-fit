"""Sở thích được xác nhận của từng hồ sơ."""

import sqlalchemy as sa
from alembic import op

revision = "0031_user_memory"
down_revision = "0030_ai_calls"


# nnkienn: mỗi loại có một giá trị và tự xoá khi rút đồng ý xử lý dữ liệu
def upgrade() -> None:
    op.create_table(
        "user_memory",
        sa.Column("profile_id", sa.Uuid,
                  sa.ForeignKey("health_consents.profile_id", ondelete="CASCADE"),
                  primary_key=True),
        sa.Column("kind", sa.String(20), primary_key=True),
        sa.Column("value", sa.String(100), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("kind IN ('spice', 'usual_dish', 'workout_time')",
                           name="ck_user_memory_kind"),
    )


# nnkienn: gỡ bảng sở thích trong lần hạ migration
def downgrade() -> None:
    op.drop_table("user_memory")
