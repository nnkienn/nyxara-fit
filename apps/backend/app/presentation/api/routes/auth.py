import secrets
from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, EmailStr, Field, SecretStr

from app.application.auth import (
    ACCESS_LIFETIME,
    FORGOT_MESSAGE,
    INVALID_SESSION,
    REGISTER_MESSAGE,
)
from app.domain.auth import TokenPair
from app.domain.errors import Unauthenticated
from app.presentation.api.auth_dependencies import (
    ACCESS_COOKIE,
    CSRF_COOKIE,
    REFRESH_COOKIE,
    Auth,
    CurrentActor,
    is_mobile,
    set_auth_cookie,
)

router = APIRouter(prefix="/auth", tags=["Xác thực"])
Password = Annotated[SecretStr, Field(max_length=128)]
OpaqueToken = Annotated[str, Field(pattern=r"^[A-Za-z0-9_-]{43}$")]


# nnkienn: kiểm tra định dạng địa chỉ cho các luồng công khai
class EmailRequest(BaseModel):
    email: EmailStr


# nnkienn: dữ liệu đăng ký và đăng nhập bằng mật khẩu
class Credentials(EmailRequest):
    password: Password


# nnkienn: mã sáu số và định danh lượt đăng ký cùng thiết bị gửi yêu cầu
class VerifyEmailRequest(BaseModel):
    registration_id: UUID
    code: Annotated[str, Field(pattern=r"^[0-9]{6}$")]


# nnkienn: mobile gửi refresh trong body, web lấy từ cookie HttpOnly
class RefreshRequest(BaseModel):
    refresh_token: OpaqueToken


# nnkienn: mật khẩu mới và bằng chứng sở hữu link đặt lại
class ResetPasswordRequest(BaseModel):
    token: OpaqueToken
    password: Password


# nnkienn: bằng chứng mật khẩu cũ khi đổi trong phiên đang dùng
class ChangePasswordRequest(BaseModel):
    old_password: Password
    new_password: Password


# nnkienn: phản hồi cùng cấu trúc cho người đã hoặc chưa có tài khoản
class MessageResponse(BaseModel):
    message: str


# nnkienn: gắn bước nhập mã với lần đăng ký mà không lộ trạng thái email
class RegistrationResponse(MessageResponse):
    registration_id: UUID


# nnkienn: JSON mang token cho mobile, web nhận token qua cookie
class SessionResponse(BaseModel):
    profile_id: UUID
    access_token: str | None = None
    refresh_token: str | None = None


# nnkienn: cấp mã frontend gửi trong header CSRF
class CSRFResponse(BaseModel):
    csrf_token: str


# nnkienn: phát mã CSRF để frontend giữ trong bộ nhớ và gửi kèm thao tác ghi
@router.get("/csrf")
def csrf(request: Request, response: Response) -> CSRFResponse:
    token = request.cookies.get(CSRF_COOKIE) or secrets.token_urlsafe(32)
    set_auth_cookie(response, CSRF_COOKIE, token, 180 * 24 * 60 * 60)
    response.headers["Cache-Control"] = "no-store"
    return CSRFResponse(csrf_token=token)


# nnkienn: đăng ký email và gửi mã xác minh qua cổng gửi thư
@router.post("/register", status_code=202)
async def register(payload: Credentials, service: Auth) -> RegistrationResponse:
    registration_id = await service.register(
        payload.email.casefold(), payload.password.get_secret_value()
    )
    return RegistrationResponse(message=REGISTER_MESSAGE, registration_id=registration_id)


# nnkienn: xác minh quyền dùng tính năng gia đình
@router.post("/verify-email", status_code=204)
async def verify_email(payload: VerifyEmailRequest, service: Auth) -> None:
    await service.verify_email(payload.registration_id, payload.code)


# nnkienn: đóng gói token theo kênh và chặn cache phản hồi phiên
def session_response(request: Request, response: Response, pair: TokenPair) -> SessionResponse:
    response.headers["Cache-Control"] = "no-store"
    if is_mobile(request):
        return SessionResponse(
            profile_id=pair.profile_id,
            access_token=pair.access_token,
            refresh_token=pair.refresh_token,
        )
    max_age = max(0, int((pair.refresh_expires_at - datetime.now(UTC)).total_seconds()))
    set_auth_cookie(
        response, ACCESS_COOKIE, pair.access_token, int(ACCESS_LIFETIME.total_seconds())
    )
    set_auth_cookie(response, REFRESH_COOKIE, pair.refresh_token, max_age)
    return SessionResponse(profile_id=pair.profile_id)


# nnkienn: tạo phiên từ thông tin đăng nhập đã xác thực
@router.post("/login", response_model_exclude_none=True)
async def login(
    payload: Credentials, request: Request, response: Response, service: Auth
) -> SessionResponse:
    client_ip = request.client.host if request.client else "unknown"
    pair = await service.login(
        payload.email.casefold(), payload.password.get_secret_value(), client_ip
    )
    return session_response(request, response, pair)


# nnkienn: đổi refresh token và trả phiên theo kênh cũ
@router.post("/refresh", response_model_exclude_none=True)
async def refresh(
    request: Request, response: Response, service: Auth, payload: RefreshRequest | None = None
) -> SessionResponse:
    if is_mobile(request):
        token = payload.refresh_token if payload else None
    else:
        token = request.cookies.get(REFRESH_COOKIE)
    if not token:
        raise Unauthenticated(INVALID_SESSION)
    return session_response(request, response, await service.refresh(token))


# nnkienn: xoá cookie phiên cùng thuộc tính host và HTTPS đã dùng khi cấp
def clear_session(response: Response) -> None:
    for name in (ACCESS_COOKIE, REFRESH_COOKIE):
        response.delete_cookie(name, path="/", secure=True, httponly=True, samesite="lax")
    response.headers["Cache-Control"] = "no-store"


# nnkienn: đăng xuất phiên hiện tại ở cả API và trình duyệt
@router.post("/logout", status_code=204)
async def logout(response: Response, service: Auth, actor: CurrentActor) -> None:
    await service.logout(actor)
    clear_session(response)


# nnkienn: gửi hướng dẫn với cùng phản hồi cho mọi email
@router.post("/forgot-password", status_code=202)
async def forgot_password(payload: EmailRequest, service: Auth) -> MessageResponse:
    await service.forgot_password(payload.email.casefold())
    return MessageResponse(message=FORGOT_MESSAGE)


# nnkienn: đặt mật khẩu mới bằng link một lần và về trạng thái đăng xuất
@router.post("/reset-password", status_code=204)
async def reset_password(payload: ResetPasswordRequest, response: Response, service: Auth) -> None:
    await service.reset_password(payload.token, payload.password.get_secret_value())
    clear_session(response)


# nnkienn: đổi mật khẩu và giữ phiên đã yêu cầu thay đổi
@router.post("/change-password", status_code=204)
async def change_password(
    payload: ChangePasswordRequest, service: Auth, actor: CurrentActor
) -> None:
    await service.change_password(
        actor, payload.old_password.get_secret_value(), payload.new_password.get_secret_value()
    )
