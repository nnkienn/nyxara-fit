from datetime import UTC, datetime
from uuid import UUID
from zoneinfo import ZoneInfo

from app.application.auth.authorization import authorize
from app.domain.auth.accounts import Account, Actor
from app.domain.billing import (
    LIMITS,
    MAX_INVITES,
    REWARD_DAYS,
    TRIAL_DAYS,
    BillingPlan,
    DailyQuota,
    Feature,
    Quota,
    extend_pro,
    plan_of,
)
from app.domain.errors import Forbidden, TrialUnavailable
from app.domain.ports.auth import AuthRateLimiter, AuthStore


# nnkienn: mã không khớp không ảnh hưởng đăng ký
async def record_invite(store: AuthStore, account: Account, code: str | None) -> None:
    if not code or len(code) != 36:
        return
    try:
        invite_code = UUID(code)
    except ValueError:
        return
    if str(invite_code) == code and invite_code != account.invite_code:
        await store.add_referral(account.id, invite_code)


# nnkienn: nhận thưởng đúng một lần trong giao dịch xác minh, khóa người mời trước khi xét trần
async def reward_invite(store: AuthStore, account: Account, now: datetime) -> None:
    inviter = await store.claim_referral(account.id, now)
    if inviter is None:
        return
    extend_pro(account, now, REWARD_DAYS)
    if inviter.rewarded_invites < MAX_INVITES:
        extend_pro(inviter, now, REWARD_DAYS)
        inviter.rewarded_invites += 1


# nnkienn: lấy gói chủ hộ nhưng đếm theo ngày địa phương của từng hồ sơ
async def reserve_ai(
    store: AuthStore, limiter: AuthRateLimiter, actor: Actor, feature: Feature, *,
    daily_only: bool = False,
) -> None:
    authorize(actor, "read", actor.profile_id)
    async with store.transaction():
        owner, timezone = await store.billing_owner(actor)
    now = datetime.now(ZoneInfo(timezone))
    cap = LIMITS[plan_of(owner, now)][feature]
    await limiter.reserve_ai(str(actor.profile_id), feature, now, cap, daily_only=daily_only)


# nnkienn: khóa tài khoản khi kích hoạt, trả cùng hợp đồng cho cả hai API
async def billing_plan(
    store: AuthStore, limiter: AuthRateLimiter, actor: Actor, public_url: str, *,
    trial: bool = False,
) -> BillingPlan:
    authorize(actor, "read", actor.profile_id)
    if trial and not actor.has_email:
        raise Forbidden("Chỉ chủ hộ có thể bắt đầu dùng thử.")
    async with store.transaction():
        account, timezone = await store.billing_owner(actor, lock=trial)
        now = datetime.now(UTC)
        available = (actor.has_email and account.trial_used_at is None
                     and plan_of(account, now) == "free")
        if trial:
            if not available:
                raise TrialUnavailable("Bạn đang dùng Pro hoặc đã dùng thử rồi.")
            account.trial_used_at = now
            extend_pro(account, now, TRIAL_DAYS)
        plan = plan_of(account, now)
        used = await limiter.ai_usage(str(actor.profile_id), now.astimezone(ZoneInfo(timezone)))
        quota = DailyQuota(**{
            key: Quota(limit, used[key], max(0, limit - used[key]))
            for key, limit in LIMITS[plan].items()
        })
        code = str(account.invite_code)
        return BillingPlan(plan, account.pro_until, available and not trial, quota,
                           code, f"{public_url}/?invite={code}", account.rewarded_invites,
                           MAX_INVITES)
