import logging
import secrets
from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import BackgroundTasks, Depends, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.application.auth import INVALID_SESSION, AuthService
from app.domain.auth import Actor
from app.domain.errors import Forbidden, Unauthenticated
from app.domain.ports.auth import EmailSender
from app.infrastructure.adapters.auth_store import SQLAuthStore

ACCESS_COOKIE = "__Host-fit_access"
REFRESH_COOKIE = "__Host-fit_refresh"
CSRF_COOKIE = "__Host-fit_csrf"
CSRF_HEADER = "X-CSRF-Token"
bearer = HTTPBearer(auto_error=False)
logger = logging.getLogger(__name__)


# nnkienn: phiên web luôn đi qua cookie, không thể chuyển sang kênh mobile bằng header
def has_auth_cookies(request: Request) -> bool:
    return ACCESS_COOKIE in request.cookies or REFRESH_COOKIE in request.cookies


# nnkienn: nhận diện client native khi không dùng phiên cookie
def is_mobile(request: Request) -> bool:
    return not has_auth_cookies(request) and request.headers.get("X-Client") == "mobile"


# nnkienn: mọi request web ghi dữ liệu cần cookie và header CSRF giống nhau
def enforce_csrf(request: Request) -> None:
    if request.method in {"GET", "HEAD", "OPTIONS"}:
        return
    if not has_auth_cookies(request) and (
        is_mobile(request) or request.headers.get("Authorization", "").lower().startswith("bearer ")
    ):
        return
    cookie = request.cookies.get(CSRF_COOKIE, "")
    header = request.headers.get(CSRF_HEADER, "")
    if not cookie or not header or not secrets.compare_digest(cookie.encode(), header.encode()):
        raise Forbidden("Yêu cầu thiếu mã CSRF hợp lệ.")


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
