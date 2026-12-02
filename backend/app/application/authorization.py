from typing import Literal
from uuid import UUID

from app.domain.auth import Actor
from app.domain.errors import Forbidden, NotFound

ProfileAction = Literal["read", "update", "family", "weekly_summary", "chat", "session"]


# nnkienn: chính chủ và người quản lý chỉ truy cập phần hồ sơ được phép
def authorize(actor: Actor, action: ProfileAction, profile_id: UUID) -> None:
    own_profile = actor.profile_id == profile_id
    manages_profile = profile_id in actor.managed_profile_ids
    family_actions = ("read", "update", "family", "weekly_summary")
    if not own_profile and not (manages_profile and action in family_actions):
        raise NotFound("Không tìm thấy hồ sơ.")
    if (action == "family" or not own_profile) and not actor.email_verified:
        raise Forbidden("Bạn cần xác minh email để dùng tính năng gia đình.")
