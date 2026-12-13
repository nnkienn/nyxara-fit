"""Đo lượt AI và tách riêng dữ liệu người dùng đồng ý chia sẻ."""

import sqlalchemy as sa
from alembic import op

revision = "0030_ai_calls"
down_revision = "0029_timed_sets"


# nnkienn: lưu số đo, câu hỏi tự nguyện và phần sửa món theo từng hồ sơ
def upgrade() -> None:
    op.create_table(
        "ai_calls",
        sa.Column("id", sa.Uuid, primary_key=True),
        sa.Column("request_id", sa.Uuid, nullable=False),
        sa.Column("profile_id", sa.Uuid, sa.ForeignKey("profiles.id", ondelete="CASCADE")),
        sa.Column("flow", sa.Text, nullable=False),
        sa.Column("prompt_version", sa.Text, nullable=False),
        sa.Column("model", sa.Text),
        sa.Column("provider", sa.Text, nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("latency_ms", sa.Integer, nullable=False),
        sa.Column("input_tokens", sa.Integer),
        sa.Column("output_tokens", sa.Integer),
        sa.Column("cost_usd", sa.Numeric(20, 10)),
        sa.Column("tools", sa.ARRAY(sa.Text), nullable=False),
        sa.Column("outcome", sa.Text, nullable=False),
        sa.Column("is_answer", sa.Boolean, nullable=False),
        sa.Column("feedback", sa.Text),
        sa.CheckConstraint("provider IN ('local', 'backup')"),
        sa.CheckConstraint("outcome IN ('ok','fallback_template','invalid_json','timeout',"
                           "'quota','error')"),
        sa.CheckConstraint("feedback IS NULL OR (is_answer AND feedback IN ('up','down'))"),
        sa.Index("ix_ai_calls_profile", "profile_id"),
        sa.Index("ix_ai_calls_started", "started_at"),
    )
    op.create_table(
        "ai_questions",
        sa.Column("call_id", sa.Uuid, sa.ForeignKey("ai_calls.id", ondelete="CASCADE"),
                  primary_key=True),
        sa.Column("question", sa.String(400), nullable=False),
        sa.Column("consented_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_table(
        "ai_photo_corrections",
        sa.Column("meal_id", sa.Uuid, sa.ForeignKey("meal_logs.id", ondelete="CASCADE"),
                  primary_key=True),
        sa.Column("item_id", sa.Uuid, primary_key=True),
        sa.Column("predicted_dish", sa.Text, nullable=False),
        sa.Column("selected_dish", sa.Text, nullable=False),
        sa.Column("predicted_factor", sa.Float),
        sa.Column("selected_factor", sa.Float),
        sa.Column("predicted_quantity", sa.Float),
        sa.Column("selected_quantity", sa.Float),
        sa.Column("predicted_options", sa.ARRAY(sa.Text), nullable=False),
        sa.Column("selected_options", sa.ARRAY(sa.Text), nullable=False),
        sa.Column("selected_grams", sa.Float),
        sa.Column("consented_at", sa.DateTime(timezone=True), nullable=False),
    )


# nnkienn: bỏ các bảng con trước lượt AI
def downgrade() -> None:
    op.drop_table("ai_photo_corrections")
    op.drop_table("ai_questions")
    op.drop_table("ai_calls")
