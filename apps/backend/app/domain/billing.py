from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Literal

from app.domain.auth.accounts import Account

Plan = Literal["free", "pro"]
Feature = Literal["photos", "coach", "estimates"]
LIMITS: dict[Plan, dict[Feature, int]] = {
    "free": {"photos": 3, "coach": 10, "estimates": 2},
    "pro": {"photos": 30, "coach": 100, "estimates": 20},
}
TRIAL_DAYS = 7
REWARD_DAYS = 7
MAX_INVITES = 5


# nnkienn: tính gói tại thời điểm yêu cầu, không cần tác vụ hạ gói
def plan_of(account: Account, now: datetime) -> Plan:
    return "pro" if account.pro_until and account.pro_until > now else "free"


# nnkienn: cộng dồn cả thưởng mời bạn và ngày cấp thủ công
def extend_pro(account: Account, now: datetime, days: int) -> None:
    if days <= 0:
        raise ValueError("Số ngày phải lớn hơn 0.")
    account.pro_until = max(now, account.pro_until or now) + timedelta(days=days)


# nnkienn: số lượt thực tế vẫn được giữ khi đổi gói trong ngày
@dataclass(frozen=True)
class Quota:
    limit: int
    used: int
    remaining: int
    remaining_ratio: float = 0.0

    def __post_init__(self) -> None:
        ratio = min(1.0, max(0.0, self.remaining / self.limit)) if self.limit > 0 else 0.0
        object.__setattr__(self, "remaining_ratio", ratio)


# nnkienn: liệt kê rõ ba trường bắt buộc cho client sinh từ OpenAPI
@dataclass(frozen=True)
class DailyQuota:
    photos: Quota
    coach: Quota
    estimates: Quota


# nnkienn: hợp đồng hiển thị quyền lợi và link mời
@dataclass(frozen=True)
class BillingPlan:
    plan: Plan
    pro_until: datetime | None
    trial_available: bool
    quota: DailyQuota
    invite_code: str
    invite_url: str
    rewarded_invites: int
    max_invites: int
    upgrade_available: bool = False
