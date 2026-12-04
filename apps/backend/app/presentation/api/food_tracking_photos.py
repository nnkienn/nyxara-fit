from io import BytesIO

from anyio import to_thread
from fastapi import Request
from PIL import Image, ImageOps, UnidentifiedImageError

from app.domain.errors import InvalidPhoto, PhotoUnavailable
from app.domain.ports.llm import VisionClient

MAX_IMAGE_BYTES = 5 * 1024 * 1024
PHOTO_TYPES = {"image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WEBP"}
PHOTO_REQUEST = {"requestBody": {"required": True, "content": {
    content_type: {"schema": {"type": "string", "format": "binary"}}
    for content_type in PHOTO_TYPES
}}}


# nnkienn: chỉ chuyển pixel của một ảnh sau khi kiểm kích thước và xoay đúng chiều
def clean_photo(data: bytes, image_format: str) -> bytes:
    try:
        with Image.open(BytesIO(data), formats=[image_format]) as original:
            animated = getattr(original, "is_animated", False)
            if original.width * original.height > 16_000_000 or animated:
                raise InvalidPhoto("Chỉ nhận một ảnh tối đa 16 megapixel.")
            original.thumbnail((1024, 1024))
            rgb = ImageOps.exif_transpose(original).convert("RGB")
            rgb.info.clear()
            output = BytesIO()
            rgb.save(output, format="JPEG", quality=90)
            return output.getvalue()
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as error:
        raise InvalidPhoto("Ảnh không đọc được hoặc sai định dạng.") from error


# nnkienn: giới hạn luồng tải lên trước khi giải mã ảnh hoặc gọi model
async def local_photo(request: Request, profile_id: str) -> tuple[VisionClient, bytes]:
    image_format = PHOTO_TYPES.get(request.headers.get("content-type", "").split(";", 1)[0].lower())
    if image_format is None:
        raise InvalidPhoto("Chỉ nhận ảnh JPEG, PNG hoặc WebP.")
    vision = request.app.state.food_tracking_vision
    if vision is None:
        raise PhotoUnavailable("Chưa cấu hình nhận dạng ảnh. Bạn có thể nhập tay.")
    await request.app.state.auth_limiter.limit_food_tracking_photos(profile_id)
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > MAX_IMAGE_BYTES:
            raise InvalidPhoto("Ảnh không được lớn hơn 5 MB.")
        data.extend(chunk)
    return vision, await to_thread.run_sync(clean_photo, bytes(data), image_format)
