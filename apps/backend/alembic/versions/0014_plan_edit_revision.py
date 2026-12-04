import sqlalchemy as sa
from alembic import op

revision = "0014_plan_edit_revision"
down_revision = "0013_water_logs_and_weigh_ins"


# nnkienn: đặt phiên bản ban đầu cho lộ trình đã có và lộ trình tạo mới
def upgrade() -> None:
    op.add_column("plans", sa.Column("revision", sa.Integer(), server_default="0", nullable=False))


# nnkienn: bỏ phiên bản chỉnh sửa khi quay lại schema trước
def downgrade() -> None:
    op.drop_column("plans", "revision")
