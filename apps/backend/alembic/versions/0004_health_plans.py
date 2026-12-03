import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0004_health_plans"
down_revision = "0003_exercise_catalog"


# nnkienn: lưu đồng ý, hồ sơ, sàng lọc và lịch tập đã sinh
def upgrade() -> None:
    op.create_table(
        "health_consents",
        sa.Column(
            "profile_id",
            sa.Uuid(),
            sa.ForeignKey("profiles.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("version", sa.String(), nullable=False),
        sa.Column("accepted_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_table(
        "health_profiles",
        sa.Column(
            "profile_id",
            sa.Uuid(),
            sa.ForeignKey("profiles.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("revision", sa.Uuid(), nullable=False),
        sa.Column("details", JSONB, nullable=False),
    )
    op.create_table(
        "screenings",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "profile_id",
            sa.Uuid(),
            sa.ForeignKey("profiles.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("answers", JSONB, nullable=False),
        sa.Column("result", sa.String(), nullable=False),
        sa.Column("advice", sa.String(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_screenings_profile_created_at", "screenings", ["profile_id", "created_at"])
    op.create_table(
        "plans",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "profile_id",
            sa.Uuid(),
            sa.ForeignKey("profiles.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("profile_revision", sa.Uuid(), nullable=False),
        sa.Column(
            "screening_id",
            sa.Uuid(),
            sa.ForeignKey("screenings.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("week_start", sa.Date(), nullable=False),
        sa.UniqueConstraint(
            "profile_id",
            "week_start",
            "profile_revision",
            "screening_id",
            name="uq_plans_profile_week_revision_screening",
        ),
    )
    op.create_table(
        "plan_sessions",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "plan_id", sa.Uuid(), sa.ForeignKey("plans.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("day", sa.Date(), nullable=False),
        sa.UniqueConstraint("plan_id", "day", name="uq_plan_sessions_day"),
    )
    op.create_table(
        "plan_items",
        sa.Column(
            "session_id",
            sa.Uuid(),
            sa.ForeignKey("plan_sessions.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("position", sa.Integer(), primary_key=True),
        sa.Column("exercise_id", sa.String(), sa.ForeignKey("exercises.id")),
        sa.Column("pattern", sa.String(), nullable=False),
        sa.Column("explanation", sa.String(), nullable=False),
    )


# nnkienn: gỡ dữ liệu T4 theo thứ tự khóa ngoại
def downgrade() -> None:
    for table in (
        "plan_items",
        "plan_sessions",
        "plans",
        "screenings",
        "health_profiles",
        "health_consents",
    ):
        op.drop_table(table)
