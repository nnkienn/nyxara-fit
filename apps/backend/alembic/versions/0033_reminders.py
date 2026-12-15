# nnkienn: liên kết máy nhận và lịch nhắc với phiên đã xác thực
"""Tùy chọn và chống nhắc trùng trên toàn hồ sơ."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0033_reminders"
down_revision = "0032_starting_goal"


# nnkienn: giữ đăng ký cũ để chính chủ xác nhận lại trên máy
def upgrade() -> None:
    op.create_table(
        "notification_preferences",
        sa.Column("profile_id", sa.Uuid(), sa.ForeignKey("profiles.id", ondelete="CASCADE"),
                  primary_key=True),
        sa.Column("session_id", sa.Uuid(), sa.ForeignKey("auth_sessions.id", ondelete="SET NULL")),
        sa.Column("subscription_id", sa.Uuid(),
                  sa.ForeignKey("push_subscriptions.id", ondelete="SET NULL"), unique=True),
        sa.Column("mobile", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("revision", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("options", JSONB(), nullable=False, server_default="{}"),
        sa.Column("paused_until", sa.DateTime(timezone=True)),
        sa.Column("last_day", sa.Date()),
        sa.Column("story_day", sa.Date()),
        sa.Column("story_key", sa.String(48)),
        sa.Column("local_at", sa.DateTime(timezone=True)),
        sa.Column("local_day", sa.Date()),
        sa.Column("local_story", sa.String(48)),
    )
    op.execute("""
        INSERT INTO notification_preferences (profile_id, last_day)
        SELECT profile_id, max(last_sent_day) FROM push_subscriptions GROUP BY profile_id
    """)


# nnkienn: bỏ lựa chọn máy và lịch nhắc riêng của hồ sơ
def downgrade() -> None:
    op.drop_table("notification_preferences")
