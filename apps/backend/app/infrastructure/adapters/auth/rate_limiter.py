import logging
from datetime import datetime, time, timedelta
from uuid import uuid4
from zoneinfo import ZoneInfo

from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.application.auth.accounts import token_digest
from app.domain.billing import Feature
from app.domain.errors import AIQuotaExceeded, RateLimited
from app.domain.ports.llm import LLMQuotaExceeded, LLMUnavailable

logger = logging.getLogger(__name__)
AI_WINDOWS: dict[Feature, tuple[str, int]] = {
    "photos": ("food-tracking-photos", 6),
    "coach": ("coach-messages", 6),
    "estimates": ("food-search", 30),
}

# nnkienn: giữ hạn mức nguyên tử ngay cả khi nhiều tiến trình nhận yêu cầu cùng lúc
RESERVE = """
-- 1 khóa: cửa sổ trượt, hoặc trần API ngoài khi window = 0.
-- 2 khóa: kiểm cửa sổ trượt và trần ngày của tính năng AI, chỉ ghi lượt nếu qua cả hai.
-- 3 khóa: cửa sổ đăng nhập, khóa tạm và số lần vượt hạn mức.
local window = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
local login = #KEYS == 3
local daily = #KEYS == 2
local time = redis.call('TIME')
local now = time[1] * 1000 + math.floor(time[2] / 1000)
local expires = tonumber(ARGV[4])
if daily or window == 0 then
    local key = KEYS[#KEYS]
    local count = tonumber(redis.call('GET', key) or '0')
    local cap = daily and tonumber(ARGV[5]) or limit
    if count >= cap then
        local wait = math.max(1, expires - now)
        return daily and -wait or wait
    end
    if not daily then
        redis.call('INCR', key)
        redis.call('PEXPIREAT', key, expires)
        return 0
    end
end
if login then
    local remaining = redis.call('PTTL', KEYS[2])
    if remaining > 0 then
        return remaining
    end
end

redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window)
if redis.call('ZCARD', KEYS[1]) >= limit then
    if not login then
        local first = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
        return math.max(1, first[2] + window - now)
    end
    local strikes = redis.call('INCR', KEYS[3])
    redis.call('PEXPIRE', KEYS[3], 86400000)
    local wait = window * (2 ^ math.min(strikes - 1, 3))
    redis.call('SET', KEYS[2], 1, 'PX', wait)
    return wait
end

redis.call('ZADD', KEYS[1], now, ARGV[3])
redis.call('PEXPIRE', KEYS[1], window)
if daily then
    redis.call('INCR', KEYS[2])
    redis.call('PEXPIREAT', KEYS[2], expires)
end
return 0
"""

# nnkienn: kiểm đồng thời trần lượt và trần USD cùng ngày/giờ hết hạn, ghi cờ cảnh báo 1 lần
RESERVE_BACKUP = """
local count = tonumber(redis.call('GET', KEYS[1]) or '0')
if count >= tonumber(ARGV[1]) then
    return 1
end
local spent = tonumber(redis.call('GET', KEYS[2]) or '0')
local budget = tonumber(ARGV[2])
local reserve = tonumber(ARGV[3])
local expires = tonumber(ARGV[4])
if spent + reserve > budget then
    local alerted = redis.call('SET', KEYS[3], '1', 'NX', 'PXAT', expires)
    return alerted and 2 or 3
end
redis.call('INCR', KEYS[1])
redis.call('PEXPIREAT', KEYS[1], expires)
redis.call('INCRBY', KEYS[2], reserve)
redis.call('PEXPIREAT', KEYS[2], expires)
return 0
"""

# nnkienn: đối soát lại chi phí thật sau khi nhận usage, giữ tổng ngày không âm
RECONCILE_BACKUP_BUDGET = """
local current = tonumber(redis.call('GET', KEYS[1]) or '0')
local updated = current + tonumber(ARGV[1])
if updated < 0 then
    updated = 0
end
redis.call('SET', KEYS[1], updated, 'PXAT', tonumber(ARGV[2]))
return updated
"""


# nnkienn: chặn sai mật khẩu theo email và IP, giới hạn thư theo địa chỉ
class RedisAuthLimiter:
    def __init__(self, redis: Redis) -> None:
        self.redis = redis
        self.reserve = redis.register_script(RESERVE)
        self.reserve_backup = redis.register_script(RESERVE_BACKUP)
        self.reconcile_budget = redis.register_script(RECONCILE_BACKUP_BUDGET)

    # nnkienn: tránh lưu email và IP dạng thô trong Redis
    def _login_key(self, email: str, ip: str) -> str:
        return f"fit:auth:login:{token_digest(f'{email}|{ip}')}"

    # nnkienn: giữ chỗ trước khi kiểm tra mật khẩu để giới hạn cả yêu cầu đồng thời
    async def reserve_login(self, email: str, ip: str) -> str:
        base = self._login_key(email, ip)
        reservation = uuid4().hex
        wait = await self.reserve(
            keys=[base, f"{base}:blocked", f"{base}:strikes"], args=[900_000, 5, reservation]
        )
        if wait:
            raise RateLimited((wait + 999) // 1000)
        return reservation

    # nnkienn: trả lại đúng lượt của lần đăng nhập thành công
    async def release_login(self, email: str, ip: str, reservation: str) -> None:
        await self.redis.zrem(self._login_key(email, ip), reservation)

    # nnkienn: gửi tối đa ba thư trong cửa sổ trượt một giờ
    async def reserve_email(self, email: str) -> bool:
        wait = await self.reserve(
            keys=[f"fit:auth:email:{token_digest(email)}"], args=[3_600_000, 3, uuid4().hex]
        )
        return wait == 0

    # nnkienn: giữ tối đa 30 lượt mỗi bước WebAuthn trong 5 phút cho một IP
    async def limit_passkey(self, stage: str, ip: str) -> None:
        digest = token_digest(f"{stage}|{ip}")
        wait = await self.reserve(
            keys=[f"fit:auth:passkey-limit:{digest}"], args=[300_000, 30, uuid4().hex]
        )
        if wait:
            raise RateLimited((wait + 999) // 1000)

    # nnkienn: kiểm hạn mức hồ sơ trước khi dùng lượt chung của nguồn mã vạch
    async def limit_food_lookup(self, profile_id: str) -> None:
        for key, limit in ((f"fit:food-lookup:{profile_id}", 6), ("fit:food-lookup", 12)):
            wait = await self.reserve(keys=[key], args=[60_000, limit, uuid4().hex])
            if wait:
                raise RateLimited((wait + 999) // 1000)

    # nnkienn: giới hạn tìm món theo phiên trước khi truy vấn model embedding cục bộ
    async def limit_food_search(self, profile_id: str) -> None:
        prefix, minute = AI_WINDOWS["estimates"]
        wait = await self.reserve(keys=[f"fit:{prefix}:{profile_id}"],
                                  args=[60_000, minute, uuid4().hex])
        if wait:
            raise RateLimited((wait + 999) // 1000)

    # nnkienn: dùng chung cửa sổ phút với ảnh cân trước khi đọc ảnh món
    async def limit_photo_upload(self, profile_id: str) -> None:
        prefix, minute = AI_WINDOWS["photos"]
        wait = await self.reserve(keys=[f"fit:{prefix}:{profile_id}"],
                                  args=[60_000, minute, uuid4().hex])
        if wait:
            raise RateLimited((wait + 999) // 1000)

    # nnkienn: giữ chung cửa sổ phút của tra món và ước tính, ảnh món và ảnh cân
    async def reserve_ai(
        self, profile_id: str, feature: Feature, now: datetime, cap: int, *,
        daily_only: bool = False,
    ) -> None:
        prefix, minute = AI_WINDOWS[feature]
        base = f"fit:{prefix}:{profile_id}"
        midnight = datetime.combine(now.date() + timedelta(days=1), time.min, now.tzinfo)
        day_key = f"{base}:{now.date()}"
        expires = int(midnight.timestamp() * 1000)
        if daily_only:
            wait = await self.reserve(keys=[day_key], args=[0, cap, "", expires])
            if wait:
                raise AIQuotaExceeded((wait + 999) // 1000)
            return
        wait = await self.reserve(
            keys=[base, day_key],
            args=[60_000, minute, uuid4().hex, expires, cap],
        )
        if wait < 0:
            raise AIQuotaExceeded((-wait + 999) // 1000)
        if wait:
            raise RateLimited((wait + 999) // 1000)

    # nnkienn: đọc cả ba bộ đếm trong một lượt Redis
    async def ai_usage(self, profile_id: str, now: datetime) -> dict[Feature, int]:
        keys = [f"fit:{prefix}:{profile_id}:{now.date()}" for prefix, _ in AI_WINDOWS.values()]
        counts = await self.redis.mget(keys)
        return {key: int(count or 0) for key, count in zip(AI_WINDOWS, counts, strict=True)}

    # nnkienn: giữ đồng thời trần lượt ngày và trần USD ngày theo chung ai_budget_timezone
    async def reserve_backup_call(
        self,
        daily_limit: int,
        *,
        budget_nano: int | None = None,
        reserve_nano: int = 0,
        budget_tz: ZoneInfo | None = None,
    ) -> tuple[str, int, int] | None:
        tz = budget_tz or ZoneInfo("Asia/Ho_Chi_Minh")
        local_day = datetime.now(tz).date()
        midnight = datetime.combine(local_day + timedelta(days=1), time.min, tz)
        expires = int(midnight.timestamp() * 1000)
        call_key = f"fit:llm-backup:{local_day}"
        if budget_nano is None:
            try:
                wait = await self.reserve(
                    keys=[call_key],
                    args=[0, daily_limit, "", expires],
                )
            except RedisError as error:
                logger.warning("llm_backup_quota_unavailable")
                raise LLMUnavailable from error
            if wait:
                logger.warning("llm_backup_daily_limit_reached")
                raise LLMQuotaExceeded
            return None
        budget_key = f"fit:llm-budget:{local_day}"
        alert_key = f"fit:llm-budget-alert:{local_day}"
        try:
            code = await self.reserve_backup(
                keys=[call_key, budget_key, alert_key],
                args=[daily_limit, budget_nano, reserve_nano, expires],
            )
        except RedisError as error:
            logger.warning("llm_backup_quota_unavailable")
            raise LLMUnavailable from error
        if code == 1:
            logger.warning("llm_backup_daily_limit_reached")
            raise LLMQuotaExceeded
        if code == 2:
            logger.warning("ai_daily_budget_reached")
            raise LLMQuotaExceeded
        if code == 3:
            raise LLMQuotaExceeded
        return budget_key, expires, reserve_nano

    # nnkienn: đối soát phần chênh giữa chi phí thật (từ usage) và mức đã giữ trước
    async def reconcile_backup_budget(
        self, budget_key: str, delta_nano: int, expires_ms: int,
    ) -> None:
        try:
            await self.reconcile_budget(keys=[budget_key], args=[delta_nano, expires_ms])
        except RedisError:
            logger.warning("ai_budget_reconcile_failed")
