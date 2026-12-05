from uuid import uuid4

from redis.asyncio import Redis

from app.application.auth import token_digest
from app.domain.errors import RateLimited

# nnkienn: giữ hạn mức nguyên tử ngay cả khi nhiều tiến trình nhận yêu cầu cùng lúc
RESERVE = """
local window = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
local login = #KEYS == 3
if login then
    local remaining = redis.call('PTTL', KEYS[2])
    if remaining > 0 then
        return remaining
    end
end

local time = redis.call('TIME')
local now = time[1] * 1000 + math.floor(time[2] / 1000)
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window)
if redis.call('ZCARD', KEYS[1]) >= limit then
    if not login then
        return window
    end
    local strikes = redis.call('INCR', KEYS[3])
    redis.call('PEXPIRE', KEYS[3], 86400000)
    local wait = window * (2 ^ math.min(strikes - 1, 3))
    redis.call('SET', KEYS[2], 1, 'PX', wait)
    return wait
end

redis.call('ZADD', KEYS[1], now, ARGV[3])
redis.call('PEXPIRE', KEYS[1], window)
return 0
"""


# nnkienn: chặn sai mật khẩu theo email và IP, giới hạn thư theo địa chỉ
class RedisAuthLimiter:
    def __init__(self, redis: Redis) -> None:
        self.redis = redis
        self.reserve = redis.register_script(RESERVE)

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

    # nnkienn: giữ hạn mức hỏi đáp model theo hồ sơ đã xác thực
    async def limit_exercise_questions(self, profile_id: str) -> None:
        wait = await self.reserve(
            keys=[f"fit:exercise-questions:{profile_id}"], args=[60_000, 6, uuid4().hex]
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
        wait = await self.reserve(keys=[f"fit:food-search:{profile_id}"],
                                  args=[60_000, 30, uuid4().hex])
        if wait:
            raise RateLimited((wait + 999) // 1000)

    # nnkienn: giới hạn chung của đọc ảnh bữa ăn và cân nặng theo hồ sơ
    async def limit_food_tracking_photos(self, profile_id: str) -> None:
        wait = await self.reserve(
            keys=[f"fit:food-tracking-photos:{profile_id}"], args=[60_000, 6, uuid4().hex]
        )
        if wait:
            raise RateLimited((wait + 999) // 1000)
