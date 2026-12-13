import sqlalchemy as sa

from app.infrastructure.adapters.auth.models import profiles
from app.infrastructure.adapters.meals.models import meal_logs
from app.infrastructure.database import Base

# nnkienn: chỉ siêu dữ liệu từng lần thử, cùng mã yêu cầu để cộng cả chi phí thử lại
ai_calls = sa.Table(
    "ai_calls", Base.metadata,
    sa.Column("id", sa.Uuid, primary_key=True),
    sa.Column("request_id", sa.Uuid, nullable=False),
    sa.Column("profile_id", sa.ForeignKey(profiles.c.id, ondelete="CASCADE")),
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

# nnkienn: nội dung tự nguyện tách khỏi số liệu vận hành
ai_questions = sa.Table(
    "ai_questions", Base.metadata,
    sa.Column("call_id", sa.ForeignKey(ai_calls.c.id, ondelete="CASCADE"), primary_key=True),
    sa.Column("question", sa.String(400), nullable=False),
    sa.Column("consented_at", sa.DateTime(timezone=True), nullable=False),
)

# nnkienn: chỉ giữ phần đã sửa, xoá cùng bản ghi bữa
ai_photo_corrections = sa.Table(
    "ai_photo_corrections", Base.metadata,
    sa.Column("meal_id", sa.ForeignKey(meal_logs.c.id, ondelete="CASCADE"), primary_key=True),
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
