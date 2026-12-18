# nnkienn: chuyển trạng thái đọc chuông, bản EN bài tập, locale hồ sơ về backend
"""Chuyển trạng thái đọc chuông, bản EN kho bài tập và locale hồ sơ về backend."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import ARRAY, JSONB

revision = "0036_backend_source_of_truth"
down_revision = "0035_daily_checkin_reminders"


# nnkienn: thêm các cột lưu nguồn sự thật phía máy chủ cho thông báo, bài tập, hồ sơ và bữa ăn
def upgrade() -> None:
    op.add_column(
        "notification_preferences",
        sa.Column(
            "read_inbox_ids",
            JSONB,
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
    )
    op.add_column("exercises", sa.Column("name_en", sa.String()))
    op.add_column(
        "exercise_guides",
        sa.Column(
            "steps_en",
            ARRAY(sa.String),
            nullable=False,
            server_default=sa.text("'{}'::text[]"),
        ),
    )
    op.add_column("exercise_guides", sa.Column("common_mistake_en", sa.String()))
    op.add_column(
        "profiles",
        sa.Column("locale", sa.String(8), nullable=False, server_default="vi"),
    )
    op.create_check_constraint(
        "ck_profiles_locale", "profiles", "locale IN ('vi', 'en')"
    )
    op.add_column(
        "meal_logs",
        sa.Column(
            "confirmed_unusual",
            sa.Boolean,
            nullable=False,
            server_default=sa.text("false"),
        ),
    )


# nnkienn: gỡ các cột đã thêm khi hoàn tác migration
def downgrade() -> None:
    op.drop_column("meal_logs", "confirmed_unusual")
    op.drop_constraint("ck_profiles_locale", "profiles", type_="check")
    op.drop_column("profiles", "locale")
    op.drop_column("exercise_guides", "common_mistake_en")
    op.drop_column("exercise_guides", "steps_en")
    op.drop_column("exercises", "name_en")
    op.drop_column("notification_preferences", "read_inbox_ids")
