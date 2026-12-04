import sqlalchemy as sa
from alembic import op

revision = "0013_water_logs_and_weigh_ins"
down_revision = "0012_meal_logs"


# nnkienn: lưu lịch sử nước và cân nặng, tự xóa theo hồ sơ
def upgrade() -> None:
    op.create_table(
        "water_logs",
        sa.Column("profile_id", sa.Uuid(), sa.ForeignKey("profiles.id", ondelete="CASCADE"),
                  primary_key=True),
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("amount_ml", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("amount_ml BETWEEN 1 AND 3000", name="ck_water_logs_amount"),
    )
    op.create_index(
        "ix_water_logs_profile_day", "water_logs", ["profile_id", "day", "created_at", "id"],
    )
    op.create_table(
        "weigh_ins",
        sa.Column("profile_id", sa.Uuid(), sa.ForeignKey("profiles.id", ondelete="CASCADE"),
                  primary_key=True),
        sa.Column("day", sa.Date(), primary_key=True),
        sa.Column("weight_kg", sa.Numeric(5, 2), nullable=False),
        sa.CheckConstraint("weight_kg BETWEEN 30 AND 250", name="ck_weigh_ins_weight"),
    )


# nnkienn: gỡ hai bảng mới khi quay lại phiên bản nhật ký calo
def downgrade() -> None:
    op.drop_table("weigh_ins")
    op.drop_table("water_logs")
