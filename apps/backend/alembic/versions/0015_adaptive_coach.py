"""Lưu tải tập, chỉnh calo, đồng ý AI dự phòng và đăng ký Web Push."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0015_adaptive_coach"
down_revision = "0014_plan_edit_revision"


# nnkienn: thêm dữ liệu tùy chọn mà vẫn đọc được lộ trình và nhật ký cũ
def upgrade() -> None:
    op.add_column("plan_items", sa.Column("prescription", JSONB))
    op.add_column("plan_items", sa.Column("load_reason", sa.String()))
    op.create_table(
        "third_party_ai_consents",
        sa.Column("profile_id", sa.Uuid(), sa.ForeignKey("profiles.id", ondelete="CASCADE"),
                  primary_key=True),
        sa.Column("notice", sa.String(), nullable=False),
        sa.Column("allowed", sa.Boolean(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_table(
        "calorie_adjustments",
        sa.Column("profile_id", sa.Uuid(), sa.ForeignKey("profiles.id", ondelete="CASCADE"),
                  primary_key=True),
        sa.Column("profile_revision", sa.Uuid(), primary_key=True),
        sa.Column("day", sa.Date(), primary_key=True),
        sa.Column("action", sa.String(), nullable=False),
        sa.Column("new_calories", sa.Integer(), nullable=False),
        sa.Column("weekly_change_pct", sa.Float()),
        sa.Column("reason", sa.String(), nullable=False),
    )
    op.create_table(
        "push_subscriptions",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("profile_id", sa.Uuid(), sa.ForeignKey("profiles.id", ondelete="CASCADE"),
                  nullable=False),
        sa.Column("endpoint", sa.String(2048), nullable=False, unique=True),
        sa.Column("p256dh", sa.String(90), nullable=False),
        sa.Column("auth", sa.String(24), nullable=False),
        sa.Column("last_sent_day", sa.Date()),
    )
    op.create_index("ix_push_subscriptions_profile_id", "push_subscriptions", ["profile_id"])


# nnkienn: gỡ riêng phần lưu tiến độ bổ sung
def downgrade() -> None:
    op.drop_table("push_subscriptions")
    op.drop_table("calorie_adjustments")
    op.drop_table("third_party_ai_consents")
    op.drop_column("plan_items", "load_reason")
    op.drop_column("plan_items", "prescription")
