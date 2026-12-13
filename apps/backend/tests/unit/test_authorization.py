from dataclasses import replace
from uuid import uuid4

import pytest

from app.application.auth.authorization import ProfileAction, authorize
from app.domain.auth.accounts import Actor
from app.domain.errors import EmailVerificationRequired, NotFound


# nnkienn: phân biệt quyền chính chủ với quyền người quản lý trên một hồ sơ khác
@pytest.mark.parametrize(
    ("action", "allowed"),
    [
        ("write_health_consent", False),
        ("write_meal", False),
        ("write_weight", False),
        ("write_water", False),
        ("write_workout", False),
        ("create_plan", True),
        ("edit_plan", True),
        ("write_screening", True),
    ],
)
def test_manager_permissions(action: ProfileAction, allowed: bool) -> None:
    managed_id = uuid4()
    manager = Actor(uuid4(), uuid4(), uuid4(), True, frozenset({managed_id}), True)
    if allowed:
        authorize(manager, action, managed_id)
    else:
        with pytest.raises(NotFound):
            authorize(manager, action, managed_id)


# nnkienn: kiểm xác minh email độc lập với quyền hồ sơ và cho phép phiên không có email
@pytest.mark.parametrize("action", [
    "write_health_consent", "write_health_profile", "write_screening",
    "write_weight", "write_meal", "write_water", "create_plan", "edit_plan",
    "write_workout", "ai_preferences", "push_preferences",
])
def test_email_health_write_policy(action: ProfileAction) -> None:
    profile_id = uuid4()
    actor = Actor(uuid4(), uuid4(), profile_id, False, frozenset(), True)
    with pytest.raises(EmailVerificationRequired, match="xác minh email"):
        authorize(actor, action, profile_id)
    authorize(replace(actor, email_verified=True), action, profile_id)
    authorize(replace(actor, has_email=False), action, profile_id)
