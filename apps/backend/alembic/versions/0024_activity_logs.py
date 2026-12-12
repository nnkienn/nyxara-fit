"""Nhật ký vận động ngoài lộ trình."""

import sqlalchemy as sa
from alembic import op

revision = "0024_activity_logs"
down_revision = "0023_habit_waterings"


# nnkienn: tạo bảng và chỉ mục vận động theo ngày của hồ sơ
def upgrade() -> None:
    op.create_table(
        "activity_logs",
        sa.Column("profile_id", sa.Uuid(), sa.ForeignKey("profiles.id", ondelete="CASCADE"),
                  primary_key=True),
        sa.Column("id", sa.Uuid, primary_key=True),
        sa.Column("day", sa.Date, nullable=False),
        sa.Column("kind", sa.String, nullable=False),
        sa.Column("minutes", sa.Integer, nullable=False),
        sa.Column("intensity", sa.String),
        sa.Column("name", sa.String(60)),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("minutes BETWEEN 1 AND 600", name="ck_activity_minutes"),
        sa.CheckConstraint(
            "kind IN ('walking','running','cycling','dancing','swimming','pickleball','other')"
            " AND (kind = 'other') = (name IS NOT NULL)"
            " AND (name IS NULL OR btrim(name) <> '')", name="ck_activity_kind",
        ),
        sa.CheckConstraint(
            "(intensity IS NOT NULL OR kind IN ('pickleball','other'))"
            " AND intensity IN ('light','moderate','vigorous')", name="ck_activity_intensity",
        ),
    )
    op.create_index("ix_activity_logs_profile_day", "activity_logs",
                    ["profile_id", "day", "created_at"])


# nnkienn: bỏ nhật ký vận động tự do khi hạ phiên bản
def downgrade() -> None:
    op.drop_table("activity_logs")
