from alembic import op

revision = "0001_enable_vector"
down_revision = None


# nnkienn: bật pgvector cho database dự án
def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS vector")


# nnkienn: gỡ pgvector khi hạ migration khởi tạo
def downgrade() -> None:
    op.execute("DROP EXTENSION vector")
