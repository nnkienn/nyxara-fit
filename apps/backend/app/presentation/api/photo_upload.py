from io import BytesIO

from anyio import to_thread
from fastapi import Request
from PIL import Image, ImageOps, UnidentifiedImageError

from app.application.auth.accounts import AuthService
from app.application.billing import reserve_ai
from app.application.health.ai_preferences import AIBackup
from app.domain.auth.accounts import Actor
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
            original.thumbnail((768, 768))
            rgb = ImageOps.exif_transpose(original).convert("RGB")
            rgb.info.clear()
            output = BytesIO()
            rgb.save(output, format="JPEG", quality=85)
            return output.getvalue()
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as error:
        raise InvalidPhoto("Ảnh không đọc được hoặc sai định dạng.") from error


# nnkienn: chọn model ảnh theo hồ sơ (nội bộ trước, không thì API ngoài khi đã đồng ý)
async def resolve_vision(
    request: Request, actor: Actor, backup: AIBackup | None,
) -> VisionClient | None:
    vision = request.app.state.food_tracking_vision
    if vision is not None:
        return vision
    if backup is not None and backup.vision is not None:
        return await backup.vision_for(actor, actor.profile_id)
    return None


# nnkienn: buộc có model ảnh cho endpoint chụp, chưa đồng ý thì mời bật đồng ý hoặc nhập tay
async def select_vision(
    request: Request, actor: Actor, backup: AIBackup | None,
) -> VisionClient:
    vision = await resolve_vision(request, actor, backup)
    if vision is not None:
        return vision
    if backup is not None and backup.vision is not None:
        raise PhotoUnavailable(
            "Hãy bật đồng ý dùng AI trong Cài đặt để nhận dạng ảnh, hoặc bạn có thể nhập tay nhé."
        )
    raise PhotoUnavailable("Chưa cấu hình nhận dạng ảnh. Bạn có thể nhập tay.")


# nnkienn: giới hạn luồng tải lên, thu nhỏ còn 768 px để ít token ảnh trước khi gọi model
async def read_photo_upload(
    request: Request, actor: Actor, auth: AuthService, *, reserve: bool = True,
) -> bytes:
    image_format = PHOTO_TYPES.get(request.headers.get("content-type", "").split(";", 1)[0].lower())
    if image_format is None:
        raise InvalidPhoto("Chỉ nhận ảnh JPEG, PNG hoặc WebP.")
    if not reserve:
        await auth.limiter.limit_photo_upload(str(actor.profile_id))
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > MAX_IMAGE_BYTES:
            raise InvalidPhoto("Ảnh không được lớn hơn 5 MB.")
        data.extend(chunk)
    image = await to_thread.run_sync(clean_photo, bytes(data), image_format)
    if reserve:
        await reserve_ai(auth.store, auth.limiter, actor, "photos")
    return image
