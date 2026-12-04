import re
from base64 import b64decode, urlsafe_b64encode
from dataclasses import dataclass
from datetime import date
from urllib.parse import urlsplit
from uuid import UUID

from cryptography.hazmat.primitives.asymmetric import ec

PUSH_HOSTS = {"fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"}


# nnkienn: chỉ nhận URL đẩy HTTPS của nhà cung cấp trình duyệt, không nhận đầu đích tùy ý
def validate_push_endpoint(value: str) -> str:
    if any(ch.isspace() or ord(ch) < 32 or ch == "\\" for ch in value):
        raise ValueError("Địa chỉ Web Push không hợp lệ.")
    url = urlsplit(value)
    host = url.hostname or ""
    if not (
        url.scheme == "https" and (host in PUSH_HOSTS or host.endswith(".push.apple.com")
                                    or host.endswith(".notify.windows.com"))
        and url.netloc in (host, f"{host}:443") and not url.fragment
        and url.path.startswith("/") and len(url.path) > 1
    ):
        raise ValueError("Chỉ nhận địa chỉ HTTPS của dịch vụ Web Push được hỗ trợ.")
    target = f"https://{host}{url.path}"
    return f"{target}?{url.query}" if url.query else target


# nnkienn: khóa trình duyệt và khóa môi trường dùng base64url đúng chiều dài
def decode_push_key(value: str, length: int) -> bytes:
    if re.fullmatch(r"[a-zA-Z0-9_-]+={0,2}", value) is None:
        raise ValueError("Khóa Web Push sai định dạng.")
    value = value.rstrip("=")
    raw = b64decode(value + "=" * (-len(value) % 4), altchars=b"-_", validate=True)
    if len(raw) != length or encode_push_key(raw) != value:
        raise ValueError("Khóa Web Push sai chiều dài hoặc định dạng.")
    return raw


# nnkienn: mã hóa điểm và khóa theo định dạng PushManager nhận trực tiếp
def encode_push_key(value: bytes) -> str:
    return urlsafe_b64encode(value).decode().rstrip("=")


# nnkienn: xác thực khóa P-256 trên đường cong và chuẩn hóa khóa lưu trong DB
def validate_subscription_key(value: str, length: int) -> str:
    raw = decode_push_key(value, length)
    if length == 65:
        ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), raw)
    return encode_push_key(raw)


# nnkienn: chỉ trả mã hủy đăng ký và ngày gửi cuối cho trình duyệt chính chủ
@dataclass(frozen=True)
class PushSubscriptionStatus:
    id: UUID
    last_sent_day: date | None
