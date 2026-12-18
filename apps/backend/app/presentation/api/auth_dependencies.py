import logging
import re
import secrets
from collections.abc import AsyncIterator
from ipaddress import ip_address, ip_network
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import BackgroundTasks, Depends, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.application.auth.accounts import INVALID_SESSION, AuthService
from app.domain.auth.accounts import Actor, AuthClient
from app.domain.errors import Forbidden, Unauthenticated
from app.domain.ports.auth import EmailSender
from app.infrastructure.adapters.auth.store import SQLAuthStore

ACCESS_COOKIE = "__Host-fit_access"
REFRESH_COOKIE = "__Host-fit_refresh"
CSRF_COOKIE = "__Host-fit_csrf"
DEVICE_COOKIE = "__Host-fit_device"
CSRF_HEADER = "X-CSRF-Token"
bearer = HTTPBearer(auto_error=False)
logger = logging.getLogger(__name__)


# nnkienn: phiên web luôn đi qua cookie, không thể chuyển sang kênh mobile bằng header
def has_auth_cookies(request: Request) -> bool:
    return ACCESS_COOKIE in request.cookies or REFRESH_COOKIE in request.cookies


# nnkienn: nhận diện client native khi không dùng phiên cookie
def is_mobile(request: Request) -> bool:
    return not has_auth_cookies(request) and request.headers.get("X-Client") == "mobile"


# nnkienn: xác định ngôn ngữ phản hồi từ tiêu đề Accept-Language của trình duyệt/ứng dụng
def request_locale(request: Request) -> Literal["vi", "en"]:
    header = request.headers.get("accept-language", "")
    for part in header.split(","):
        tag = part.split(";", 1)[0].strip().lower()
        if tag.startswith("en"):
            return "en"
        if tag.startswith("vi"):
            return "vi"
    return "vi"


# nnkienn: dùng địa chỉ đã qua kiểm proxy của Uvicorn, chỉ lưu tiền tố cho nhật ký
def auth_client(request: Request) -> AuthClient:
    ip = request.client.host if request.client else "unknown"
    try:
        address = ip_address(ip)
        prefix = str(ip_network((address, 24 if address.version == 4 else 64), strict=False))
    except ValueError:
        prefix = None
    mobile = is_mobile(request)
    marker = request.headers.get("X-Fit-Device") if mobile else request.cookies.get(DEVICE_COOKIE)
    try:
        device_id = UUID(marker) if marker else uuid4()
    except ValueError:
        device_id = uuid4()
    label = device_label(
        request.headers.get("user-agent", ""),
        mobile=mobile,
        locale=request_locale(request),
    )
    return AuthClient(ip, prefix, label, device_id)


# nnkienn: gọi đúng trình duyệt và hệ điều hành theo ngôn ngữ đang xem, Android xét trước Linux
def device_label(agent: str, *, mobile: bool, locale: Literal["vi", "en"] = "vi") -> str:
    lowered = agent.lower()
    browser = ""
    browsers = (
        ("edg/", "Edge"), ("opr/", "Opera"), ("chrome/", "Chrome"), ("crios/", "Chrome"),
        ("firefox/", "Firefox"), ("fxios/", "Firefox"), ("safari/", "Safari"),
    )
    chromium = ("chrome/", "crios/", "edg/", "opr/")
    is_chromium = any(mark in lowered for mark in chromium)
    for token, name in browsers:
        if token in lowered and not (name == "Safari" and is_chromium):
            browser = name
            break
    platform = ""
    for match, name in (("iphone", "iPhone"), ("ipad", "iPad"), ("android", "Android"),
                        ("windows", "Windows"), ("macintosh", "Mac"), ("linux", "Linux")):
        if match in lowered:
            platform = name
            break
    if browser and platform:
        connector = "on" if locale == "en" else "trên"
        return f"{browser} {connector} {platform}"
    if browser:
        return browser
    if locale == "en":
        kind = "App" if mobile else "Browser"
    else:
        kind = "Ứng dụng" if mobile else "Trình duyệt"
    return f"{kind} · {platform}" if platform else kind


# nnkienn: chuyển nhãn thiết bị đã lưu sang đúng ngôn ngữ đang hiển thị trên màn Bảo mật
def localize_device_name(name: str | None, locale: Literal["vi", "en"]) -> str | None:
    if not name:
        return name
    if locale == "en":
        localized = re.sub(r"^([A-Za-z]+) trên (.+)$", r"\1 on \2", name)
        localized = re.sub(r"^Ứng dụng(\b| · )", r"App\1", localized)
        return re.sub(r"^Trình duyệt(\b| · )", r"Browser\1", localized)
    localized = re.sub(r"^([A-Za-z]+) on (.+)$", r"\1 trên \2", name)
    localized = re.sub(r"^App(\b| · )", r"Ứng dụng\1", localized)
    return re.sub(r"^Browser(\b| · )", r"Trình duyệt\1", localized)


# nnkienn: mọi request web ghi dữ liệu cần cookie và header CSRF giống nhau
def enforce_csrf(request: Request) -> None:
    if request.method in {"GET", "HEAD", "OPTIONS"}:
        return
    if request.method == "POST" and request.url.path in {
        "/auth/oauth/apple/callback",
        "/auth/oauth/apple/notifications",
        "/auth/oauth/facebook/data-deletion",
        "/auth/oauth/facebook/deauthorize",
    }:
        # Callback/webhook cross-site xác minh bằng state một lần, JWKS Apple hoặc HMAC Meta.
        return
    if not has_auth_cookies(request) and (
        is_mobile(request) or request.headers.get("Authorization", "").lower().startswith("bearer ")
    ):
        return
    web_csrf_token(request)


# nnkienn: lấy dấu trình duyệt chỉ sau khi xác minh cặp cookie và header CSRF
def web_csrf_token(request: Request) -> str:
    cookie = request.cookies.get(CSRF_COOKIE, "")
    header = request.headers.get(CSRF_HEADER, "")
    if not cookie or not header or not secrets.compare_digest(cookie.encode(), header.encode()):
        raise Forbidden("Yêu cầu thiếu mã CSRF hợp lệ.")
    return cookie


# nnkienn: giới hạn cookie host hiện tại, chỉ gửi qua HTTPS
def set_auth_cookie(response: Response, name: str, value: str, max_age: int) -> None:
    response.set_cookie(
        name, value, max_age=max_age, path="/", secure=True, httponly=True, samesite="lax"
    )


# nnkienn: gửi thư sau HTTP response để thời gian SMTP không lộ email đã đăng ký
class DeferredEmailSender:
    def __init__(self, background: BackgroundTasks, sender: EmailSender) -> None:
        self.background = background
        self.sender = sender

    # nnkienn: đăng ký việc gửi sau khi giao dịch thành công
    async def send(self, to: str, subject: str, body: str) -> None:
        self.background.add_task(self._deliver, to, subject, body)

    # nnkienn: chỉ ghi loại lỗi gửi thư, bỏ dữ liệu thư và mã
    async def _deliver(self, to: str, subject: str, body: str) -> None:
        try:
            await self.sender.send(to, subject, body)
        except OSError:
            logger.warning("auth_email_delivery_failed")


# nnkienn: gắn kho phiên vào một kết nối cho từng request
async def auth_service(request: Request, background: BackgroundTasks) -> AsyncIterator[AuthService]:
    state = request.app.state
    async with state.session_factory() as session:
        yield AuthService(
            SQLAuthStore(session),
            state.passwords,
            state.tokens,
            state.auth_limiter,
            DeferredEmailSender(background, state.email_sender),
            str(state.settings.auth_public_web_url),
            state.totp,
            auth_client(request),
            state.oauth,
            state.passkeys,
        )


Auth = Annotated[AuthService, Depends(auth_service)]


# nnkienn: nạp người dùng từ access token web hoặc mobile và phiên còn hiệu lực
async def current_actor(
    request: Request,
    service: Auth,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> Actor:
    if has_auth_cookies(request):
        token = request.cookies.get(ACCESS_COOKIE)
    else:
        token = credentials.credentials if credentials else None
    if not token:
        raise Unauthenticated(INVALID_SESSION)
    return await service.authenticate(token)


CurrentActor = Annotated[Actor, Depends(current_actor)]
