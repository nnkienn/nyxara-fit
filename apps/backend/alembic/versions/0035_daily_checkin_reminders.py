# nnkienn: chống gửi trùng và theo dõi lịch cục bộ cho lời nhắc ăn uống cuối ngày
"""Bổ sung dấu gửi và lịch cục bộ cho nhắc ăn uống cuối ngày."""

import sqlalchemy as sa
from alembic import op

revision = "0035_daily_checkin_reminders"
down_revision = "0034_oauth_compliance"


# nnkienn: thêm cột theo dõi riêng cho nhắc ăn uống cuối ngày trên bảng tùy chọn thông báo
def upgrade() -> None:
    op.add_column("notification_preferences", sa.Column("last_checkin_day", sa.Date()))
    op.add_column(
        "notification_preferences",
        sa.Column("local_checkin_at", sa.DateTime(timezone=True)),
    )
    op.add_column("notification_preferences", sa.Column("local_checkin_day", sa.Date()))


# nnkienn: gỡ các cột nhắc ăn uống cuối ngày khi hoàn tác migration
def downgrade() -> None:
    op.drop_column("notification_preferences", "local_checkin_day")
    op.drop_column("notification_preferences", "local_checkin_at")
    op.drop_column("notification_preferences", "last_checkin_day")
