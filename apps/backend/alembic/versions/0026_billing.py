"""Gói theo tài khoản và thưởng mời bạn."""

import sqlalchemy as sa
from alembic import op

revision = "0026_billing"
down_revision = "0025_meal_favorites"


# nnkienn: sinh mã riêng cho cả tài khoản cũ, mỗi người mới chỉ có một lời mời
def upgrade() -> None:
    op.add_column("users", sa.Column("pro_until", sa.DateTime(timezone=True)))
    op.add_column("users", sa.Column("trial_used_at", sa.DateTime(timezone=True)))
    op.add_column("users", sa.Column("invite_code", sa.Uuid(), nullable=False,
                                    server_default=sa.text("gen_random_uuid()")))
    op.create_unique_constraint("uq_users_invite_code", "users", ["invite_code"])
    op.add_column("users", sa.Column("rewarded_invites", sa.Integer(), nullable=False,
                                    server_default="0"))
    op.create_table(
        "referrals",
        sa.Column("invitee_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"),
                  primary_key=True),
        sa.Column("inviter_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"),
                  nullable=False),
        sa.Column("rewarded_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint("invitee_id <> inviter_id", name="ck_referrals_distinct"),
    )


# nnkienn: gỡ quyền lợi mà giữ nguyên tài khoản
def downgrade() -> None:
    op.drop_table("referrals")
    for name in ("rewarded_invites", "invite_code", "trial_used_at", "pro_until"):
        op.drop_column("users", name)
