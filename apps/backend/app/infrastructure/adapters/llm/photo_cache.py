from collections.abc import Awaitable, Callable
from contextlib import AbstractAsyncContextManager
from hashlib import sha256
from typing import TypeVar
from uuid import UUID

from pydantic import TypeAdapter
from redis.asyncio import Redis
from redis.exceptions import LockError

from app.domain.errors import PhotoUnavailable

Result = TypeVar("Result")


# nnkienn: dùng lại kết quả của cùng hồ sơ và loại nhận diện, chỉ lưu băm và kết quả
class RedisPhotoCache:
    # nnkienn: dùng Redis chung với bộ giới hạn ảnh
    def __init__(self, redis: Redis) -> None:
        self.redis = redis

    # nnkienn: chỉ xoá kết quả và lựa chọn của hồ sơ này, không xoá khoá đang giữ
    async def clear_profile(self, profile_id: UUID) -> None:
        for prefix in ("photo", "meal-photo-first"):
            async for key in self.redis.scan_iter(match=f"fit:{prefix}:{profile_id}:*"):
                if not key.endswith(b":lock"):
                    await self.redis.delete(key)

    # nnkienn: khóa theo băm để ảnh gửi đồng thời chỉ gọi model một lần
    async def recognize(
        self, profile_id: UUID, kind: str, image: bytes, result_type: type[Result],
        read: Callable[[], Awaitable[Result]], write: AbstractAsyncContextManager[None],
    ) -> Result:
        key = f"fit:photo:{profile_id}:{kind}:{sha256(image).hexdigest()}"
        schema = TypeAdapter(result_type)
        cached = await self.redis.get(key)
        if cached is not None:
            return schema.validate_json(cached)
        try:
            async with self.redis.lock(f"{key}:lock", timeout=135, blocking_timeout=130):
                cached = await self.redis.get(key)
                if cached is not None:
                    return schema.validate_json(cached)
                result = await read()
                async with write:
                    await self.redis.set(key, schema.dump_json(result), ex=600)
                return result
        except LockError as error:
            raise PhotoUnavailable("Tạm chưa đọc được ảnh, bạn nhập tay giúp nhé.") from error

    # nnkienn: nối bản xem trước ảnh với lựa chọn đầu tiên do backend lưu
    async def remember_first_photo_choice(self, profile_id: UUID, key: UUID, name: str) -> None:
        await self.redis.set(f"fit:meal-photo-first:{profile_id}:{key}", name, ex=86_400)

    # nnkienn: mã xem trước chỉ đọc được bởi đúng hồ sơ đã gửi ảnh
    async def first_photo_choice(self, profile_id: UUID, key: UUID) -> str | None:
        value = await self.redis.get(f"fit:meal-photo-first:{profile_id}:{key}")
        return value.decode("utf-8") if value is not None else None
