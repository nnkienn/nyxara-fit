from typing import Literal
from uuid import UUID

from app.domain.auth.accounts import Actor, AdminSection, Role, is_staff
from app.domain.errors import EmailVerificationRequired, Forbidden, NotFound

ProfileAction = Literal[
    "record_event",
    "export_data",
    "withdraw_consent",
    "read",
    "update",
    "family",
    "read_report",
    "chat",
    "session",
    "managed_account",
    "admin_content",
    "admin_privacy",
    "ai_preferences",
    "user_memory",
    "push_preferences",
    "write_health_consent",
    "write_health_profile",
    "write_screening",
    "write_weight",
    "write_meal",
    "write_water",
    "create_plan",
    "edit_plan",
    "write_workout",
    "water_tree",
]
# nnkienn: bảng quyền quản trị duy nhất theo vai trò
ADMIN_ACTION_ROLES: dict[ProfileAction, frozenset[Role]] = {
    "admin_content": frozenset({"admin", "content_admin"}),
    "admin_privacy": frozenset({"admin", "privacy_admin"}),
}
ROLE_ADMIN_SECTIONS: dict[Role, tuple[AdminSection, ...]] = {
    "user": (),
    "admin": ("content", "privacy"),
    "content_admin": ("content",),
    "privacy_admin": ("privacy",),
}
EMAIL_VERIFICATION_ACTIONS: set[ProfileAction] = {
    "write_health_consent",
    "write_health_profile",
    "write_screening",
    "write_weight",
    "write_meal",
    "write_water",
    "create_plan",
    "edit_plan",
    "write_workout",
    "water_tree",
    "ai_preferences",
    "user_memory",
    "push_preferences",
}
MANAGED_PROFILE_ACTIONS: set[ProfileAction] = {
    "read",
    "update",
    "family",
    "read_report",
    "managed_account",
    "write_health_profile",
    "write_screening",
    "create_plan",
    "edit_plan",
}
VERIFY_HEALTH_MESSAGE = "Bạn cần xác minh email trước khi ghi dữ liệu sức khỏe."


# nnkienn: chỉ yêu cầu xác minh với tài khoản có địa chỉ email
def needs_health_verification(actor: Actor) -> bool:
    return actor.has_email and not actor.email_verified


# nnkienn: trả danh sách khu quản trị được phép sau khi nhân sự đã xác thực hai bước
def admin_sections_for(actor: Actor) -> list[AdminSection]:
    if not is_staff(actor.role) or not actor.mfa_verified:
        return []
    return list(ROLE_ADMIN_SECTIONS[actor.role])


# nnkienn: chính chủ, người quản lý và các vai trò quản trị chỉ truy cập phần được phép
def authorize(actor: Actor, action: ProfileAction, profile_id: UUID) -> None:
    allowed_roles = ADMIN_ACTION_ROLES.get(action)
    if allowed_roles is not None and actor.role not in allowed_roles:
        raise Forbidden("Trang này chỉ dành cho quản trị viên có quyền phù hợp.")
    if is_staff(actor.role) and action != "session" and not actor.mfa_verified:
        raise Forbidden("Quản trị viên cần xác thực hai bước trước khi truy cập.")
    own_profile = actor.profile_id == profile_id
    manages_profile = profile_id in actor.managed_profile_ids
    if not own_profile and not (manages_profile and action in MANAGED_PROFILE_ACTIONS):
        raise NotFound("Không tìm thấy hồ sơ.")
    if action in EMAIL_VERIFICATION_ACTIONS and needs_health_verification(actor):
        raise EmailVerificationRequired(VERIFY_HEALTH_MESSAGE)
    if (action == "family" or not own_profile) and not actor.email_verified:
        raise Forbidden("Bạn cần xác minh email để dùng tính năng gia đình.")
