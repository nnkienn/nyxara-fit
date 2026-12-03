import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import ARRAY, JSONB

revision = "0003_exercise_catalog"
down_revision = "0002_auth"


# nnkienn: tạo kho điều kiện chọn bài và hướng dẫn hiển thị
def upgrade() -> None:
    op.create_table(
        "exercises",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("group", sa.String(), nullable=False),
        sa.Column("name_vi", sa.String(), nullable=False),
        sa.Column("pattern", sa.String(), nullable=False),
        sa.Column("equipment", ARRAY(sa.String()), nullable=False),
        sa.Column("level", sa.Integer(), nullable=False),
        sa.Column("joint_load", JSONB, nullable=False),
        sa.Column("settings", ARRAY(sa.String()), nullable=False),
        sa.CheckConstraint("level BETWEEN 1 AND 3", name="ck_exercises_level"),
        sa.CheckConstraint("\"group\" IN ('gym', 'home', 'gentle')", name="ck_exercises_group"),
    )
    op.create_table(
        "exercise_guides",
        sa.Column(
            "exercise_id",
            sa.String(),
            sa.ForeignKey("exercises.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("steps", ARRAY(sa.String()), nullable=False),
        sa.Column("common_mistake", sa.String(), nullable=False),
        sa.Column("image_url", sa.String(), nullable=False),
        sa.Column("image_credit", JSONB),
        sa.Column("video_url", sa.String()),
        sa.Column("video_verified", sa.Boolean(), nullable=False),
        sa.CheckConstraint("NOT video_verified OR video_url IS NOT NULL", name="ck_guides_video"),
    )


# nnkienn: gỡ bảng hướng dẫn trước bảng bài tập
def downgrade() -> None:
    op.drop_table("exercise_guides")
    op.drop_table("exercises")
