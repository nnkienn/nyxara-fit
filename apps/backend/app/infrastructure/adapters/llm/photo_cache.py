from collections.abc import Awaitable, Callable
from contextlib import AbstractAsyncContextManager
from hashlib import sha256
from typing import TypeVar
from uuid import UUID

from pydantic import TypeAdapter
from redis.asyncio import Redis
from redis.exceptions import LockError

from app.application.nutrition.meals import PhotoDish, PhotoRecognition
from app.domain.errors import NotFound, PhotoUnavailable
from app.domain.nutrition.meals import FoodLabel

Result = TypeVar("Result")
recognition_schema = TypeAdapter(PhotoRecognition)
label_schema = TypeAdapter(FoodLabel)


# nnkienn: dùng lại kết quả của cùng hồ sơ và loại nhận diện, chỉ lưu băm và kết quả
class RedisPhotoCache:
    # nnkienn: dùng Redis chung với bộ giới hạn ảnh
    def __init__(self, redis: Redis) -> None:
        self.redis = redis

    # nnkienn: chỉ xoá kết quả và lựa chọn của hồ sơ này, không xoá khoá đang giữ
    async def clear_profile(self, profile_id: UUID) -> None:
        for prefix in ("photo", "meal-photo-first", "meal-photo-review", "meal-photo-estimate"):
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
            async with self.redis.lock(f"{key}:lock", timeout=65, blocking_timeout=57):
                cached = await self.redis.get(key)
                if cached is not None:
                    return schema.validate_json(cached)
                result = await read()
                async with write:
                    await self.redis.set(key, schema.dump_json(result), ex=600)
                return result
        except LockError as error:
            raise PhotoUnavailable("Tạm chưa đọc được ảnh, bạn nhập tay giúp nhé.") from error

    # nnkienn: mã xem trước chỉ đọc được bởi đúng hồ sơ đã gửi ảnh
    async def first_photo_choice(self, profile_id: UUID, key: UUID) -> str | None:
        value = await self.redis.get(f"fit:meal-photo-first:{profile_id}:{key}")
        return value.decode("utf-8") if value is not None else None

    # nnkienn: giữ quan sát theo bản xem trước, không giữ ảnh hoặc khóa tra theo tên
    async def remember_photo(
        self, profile_id: UUID, key: UUID, result: PhotoRecognition, first: str,
    ) -> None:
        async with self.redis.pipeline(transaction=True) as writes:
            writes.set(f"fit:meal-photo-review:{profile_id}:{key}",
                       recognition_schema.dump_json(result), ex=86_400)
            writes.set(f"fit:meal-photo-first:{profile_id}:{key}", first, ex=86_400)
            await writes.execute()

    # nnkienn: mã món chỉ hợp lệ trong bản xem trước của chính hồ sơ
    async def photo_dish(self, profile_id: UUID, review_id: UUID, item_id: UUID) -> PhotoDish:
        value = await self.redis.get(f"fit:meal-photo-review:{profile_id}:{review_id}")
        if value is not None:
            part = next((item for item in recognition_schema.validate_json(value).items
                         if item.id == item_id), None)
            if part is not None:
                return part
        raise NotFound("Không tìm thấy món trong ảnh. Bạn xem lại ảnh hoặc nhập tay nhé.")

    # nnkienn: đọc nhãn ảnh theo hồ sơ để lập nháp mà không tạo phiếu duyệt kho
    async def photo_estimate(self, profile_id: UUID, key: UUID) -> FoodLabel | None:
        value = await self.redis.get(f"fit:meal-photo-estimate:{profile_id}:{key}")
        return label_schema.validate_json(value) if value is not None else None

    # nnkienn: yêu cầu đồng thời cho một món ảnh dùng chung một nhãn đã tính
    async def estimate_photo(
        self, profile_id: UUID, key: UUID, read: Callable[[], Awaitable[FoodLabel | None]],
        write: AbstractAsyncContextManager[None],
    ) -> FoodLabel | None:
        lock = f"fit:meal-photo-estimate:{profile_id}:{key}:lock"
        try:
            async with self.redis.lock(lock, timeout=35, blocking_timeout=30):
                label = await self.photo_estimate(profile_id, key)
                if label is not None:
                    return label
                label = await read()
                if label is not None:
                    async with write:
                        await self.redis.set(f"fit:meal-photo-estimate:{profile_id}:{key}",
                                             label_schema.dump_json(label), ex=600)
                return label
        except LockError as error:
            raise PhotoUnavailable("Tạm chưa ước tính được ảnh, bạn nhập tay giúp nhé.") from error
