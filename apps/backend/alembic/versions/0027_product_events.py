"""Ngày hoạt động và sự kiện sản phẩm theo hồ sơ."""

import sqlalchemy as sa
from alembic import op

revision = "0027_product_events"
down_revision = "0026_billing"


# nnkienn: tự xóa dấu hoạt động khi chủ hồ sơ rút đồng ý
def upgrade() -> None:
    op.create_table(
        "active_days",
        sa.Column("profile_id", sa.Uuid(), sa.ForeignKey("profiles.id", ondelete="CASCADE"),
                  primary_key=True),
        sa.Column("day", sa.Date(), primary_key=True),
    )
    op.create_table(
        "product_events",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("profile_id", sa.Uuid(), sa.ForeignKey("profiles.id", ondelete="CASCADE"),
                  nullable=False),
        sa.Column("kind", sa.String(), nullable=False),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("kind IN ('card_shared', 'invite_sent')", name="ck_product_events_kind"),
    )
    op.create_index("ix_product_events_profile_day", "product_events", ["profile_id", "day"])


# nnkienn: chỉ bỏ hai bảng đo sản phẩm
def downgrade() -> None:
    op.drop_table("product_events")
    op.drop_table("active_days")
