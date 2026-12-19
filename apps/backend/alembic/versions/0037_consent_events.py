# nnkienn: nhật ký đồng ý chỉ ghi thêm làm bằng chứng theo NĐ 356/2025
"""Lưu lịch sử cấp, từ chối và rút đồng ý độc lập với vòng đời hồ sơ."""

import sqlalchemy as sa
from alembic import op

revision = "0037_consent_events"
down_revision = "0036_backend_source_of_truth"


# nnkienn: tạo bảng nhật ký và chép trạng thái đồng ý đang có làm mốc đầu tiên
def upgrade() -> None:
    op.create_table(
        "consent_events",
        sa.Column("id", sa.Uuid, primary_key=True),
        sa.Column("profile_id", sa.Uuid, nullable=False, index=True),
        sa.Column("kind", sa.String(16), nullable=False),
        sa.Column("action", sa.String(16), nullable=False),
        sa.Column("version", sa.String, nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "kind IN ('health', 'third_party_ai')", name="ck_consent_events_kind"
        ),
        sa.CheckConstraint(
            "action IN ('granted', 'declined', 'withdrawn')", name="ck_consent_events_action"
        ),
    )
    op.execute(
        "INSERT INTO consent_events (id, profile_id, kind, action, version, occurred_at) "
        "SELECT gen_random_uuid(), profile_id, 'health', 'granted', version, accepted_at "
        "FROM health_consents"
    )
    op.execute(
        "INSERT INTO consent_events (id, profile_id, kind, action, version, occurred_at) "
        "SELECT gen_random_uuid(), profile_id, 'third_party_ai', "
        "CASE WHEN allowed THEN 'granted' ELSE 'declined' END, notice, updated_at "
        "FROM third_party_ai_consents"
    )


# nnkienn: gỡ bảng nhật ký đồng ý khi hoàn tác
def downgrade() -> None:
    op.drop_table("consent_events")
