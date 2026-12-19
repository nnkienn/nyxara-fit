import secrets
from dataclasses import replace
from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, EmailStr, Field, SecretStr

from app.application.auth.accounts import (
    ACCESS_LIFETIME,
    CHANGE_EMAIL_MESSAGE,
    FORGOT_MESSAGE,
    INVALID_SESSION,
    REGISTER_MESSAGE,
)
from app.application.auth.authorization import admin_sections_for
from app.domain.auth.accounts import (
    AdminSection,
    AuthEvent,
    ManagedInvitation,
    ManagedProfile,
    MfaLogin,
    SessionDetails,
    TokenPair,
    TotpStatus,
    WebDestination,
)
from app.domain.auth.oauth import SignInMethods
from app.domain.errors import Unauthenticated
from app.presentation.api.auth_dependencies import (
    ACCESS_COOKIE,
    CSRF_COOKIE,
    DEVICE_COOKIE,
    REFRESH_COOKIE,
    Auth,
    CurrentActor,
    is_mobile,
    localize_device_name,
    request_locale,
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


# nnkienn: chỉ đăng ký mới nhận mã mời
class RegistrationRequest(Credentials):
    invite_code: str | None = None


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


# nnkienn: xác thực lại cho thao tác xóa dữ liệu vĩnh viễn
class DeleteAccountRequest(BaseModel):
    password: Password
    code: Annotated[SecretStr, Field(min_length=6, max_length=16)] | None = None


# nnkienn: yêu cầu đổi email cùng bằng chứng xác thực lại chính chủ
class ChangeEmailRequest(DeleteAccountRequest):
    email: EmailStr


# nnkienn: tên hiển thị của hồ sơ gia đình, dùng để chọn đúng người
class ManagedProfileRequest(BaseModel):
    display_name: Annotated[str, Field(min_length=1, max_length=80, pattern=r".*\S.*")]


# nnkienn: chấp nhận mã sáu số hoặc bằng chứng ngẫu nhiên trong QR
class ManagedLoginRequest(BaseModel):
    code: Annotated[str, Field(pattern=r"^(?:[0-9]{6}|[A-Za-z0-9_-]{43})$")]


# nnkienn: bước thứ hai chấp nhận mã ứng dụng hoặc mã dự phòng
class MfaCodeRequest(BaseModel):
    code: Annotated[SecretStr, Field(min_length=6, max_length=16)]


# nnkienn: xác minh mã cùng bằng chứng đăng nhập sau mật khẩu
class MfaLoginRequest(MfaCodeRequest):
    challenge: OpaqueToken


# nnkienn: yêu cầu mật khẩu hiện tại để cấp khóa xác thực mới
class TotpSetupRequest(BaseModel):
    password: Password


# nnkienn: yêu cầu xác thực lại cả hai yếu tố trước khi tắt
class TotpDisableRequest(MfaCodeRequest):
    password: Password


# nnkienn: chỉ trả khóa thiết lập trong phản hồi có cấm cache
class TotpSetupResponse(BaseModel):
    secret: str


# nnkienn: mã dự phòng chỉ được hiển thị khi vừa bật xác thực hai bước
class RecoveryCodesResponse(BaseModel):
    recovery_codes: list[str]


# nnkienn: phản hồi cùng cấu trúc cho người đã hoặc chưa có tài khoản
class MessageResponse(BaseModel):
    message: str


# nnkienn: trả lối vào và danh sách khu quản trị được phép từ backend
class SessionEntry(BaseModel):
    destination: WebDestination
    admin_sections: list[AdminSection]


# nnkienn: gắn bước nhập mã với lần đăng ký mà không lộ trạng thái email
class RegistrationResponse(MessageResponse):
    registration_id: UUID


# nnkienn: JSON mang token cho mobile, web nhận token qua cookie
class SessionResponse(BaseModel):
    profile_id: UUID
    access_token: str | None = None
    refresh_token: str | None = None
    mfa_enrollment_required: bool | None = None
    device_id: UUID | None = None
    managed_profile: bool | None = None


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
async def register(payload: RegistrationRequest, service: Auth) -> RegistrationResponse:
    registration_id = await service.register(
        payload.email.casefold(), payload.password.get_secret_value(), payload.invite_code
    )
    return RegistrationResponse(message=REGISTER_MESSAGE, registration_id=registration_id)


# nnkienn: xác minh quyền dùng tính năng gia đình
@router.post("/verify-email", status_code=204)
async def verify_email(payload: VerifyEmailRequest, service: Auth) -> None:
    await service.verify_email(payload.registration_id, payload.code)


# nnkienn: đóng gói token theo kênh và chặn cache phản hồi phiên
def session_response(request: Request, response: Response, pair: TokenPair) -> SessionResponse:
    response.headers["Cache-Control"] = "no-store"
    enrollment_required = pair.mfa_enrollment_required or None
    if is_mobile(request):
        return SessionResponse(
            profile_id=pair.profile_id,
            access_token=pair.access_token,
            refresh_token=pair.refresh_token,
            mfa_enrollment_required=enrollment_required,
            device_id=pair.device_id,
            managed_profile=pair.managed_profile or None,
        )
    max_age = max(0, int((pair.refresh_expires_at - datetime.now(UTC)).total_seconds()))
    set_auth_cookie(
        response, ACCESS_COOKIE, pair.access_token, int(ACCESS_LIFETIME.total_seconds())
    )
    set_auth_cookie(response, REFRESH_COOKIE, pair.refresh_token, max_age)
    if pair.device_id:
        set_auth_cookie(response, DEVICE_COOKIE, str(pair.device_id), 180 * 24 * 60 * 60)
    return SessionResponse(
        profile_id=pair.profile_id,
        mfa_enrollment_required=enrollment_required,
        managed_profile=pair.managed_profile or None,
    )


# nnkienn: đọc lối vào và khu quản trị được phép từ phiên hiện hành
@router.get("/session")
def current_session(response: Response, service: Auth, actor: CurrentActor) -> SessionEntry:
    response.headers["Cache-Control"] = "no-store"
    return SessionEntry(
        destination=service.web_destination(actor),
        admin_sections=admin_sections_for(actor),
    )


# nnkienn: tạo phiên từ thông tin đăng nhập đã xác thực
@router.post("/login", response_model_exclude_none=True)
async def login(
    payload: Credentials, request: Request, response: Response, service: Auth
) -> SessionResponse | MfaLogin:
    result = await service.login(payload.email.casefold(), payload.password.get_secret_value())
    if isinstance(result, MfaLogin):
        response.headers["Cache-Control"] = "no-store"
        return result
    return session_response(request, response, result)


# nnkienn: chỉ cấp phiên mới sau khi xác minh bước thứ hai
@router.post("/login/mfa", response_model_exclude_none=True)
async def login_mfa(
    payload: MfaLoginRequest, request: Request, response: Response, service: Auth
) -> SessionResponse:
    result = await service.login_mfa(payload.challenge, payload.code.get_secret_value())
    return session_response(request, response, result)


# nnkienn: đăng nhập hồ sơ được quản lý từ một mã chỉ dùng được một lần
@router.post("/managed-login", response_model_exclude_none=True)
async def login_managed(
    payload: ManagedLoginRequest, request: Request, response: Response, service: Auth
) -> SessionResponse:
    return session_response(request, response, await service.login_managed(payload.code))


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
    await service.revoke_session(actor, actor.session_id)
    clear_session(response)
    response.headers["X-Reminders-Clear"] = "1"


# nnkienn: cho chính chủ xem các phiên của tài khoản
# nnkienn: trả danh sách phiên đang hoạt động kèm tên thiết bị đúng ngôn ngữ đang xem
@router.get("/sessions")
async def list_sessions(
    request: Request, response: Response, service: Auth, actor: CurrentActor
) -> list[SessionDetails]:
    response.headers["Cache-Control"] = "no-store"
    locale = request_locale(request)
    return [
        replace(item, device_name=localize_device_name(item.device_name, locale))
        for item in await service.sessions(actor)
    ]


# nnkienn: chỉ expose nhật ký của tài khoản trong phiên hiện tại, đổi nhãn thiết bị theo ngôn ngữ
@router.get("/events")
async def list_events(
    request: Request, response: Response, service: Auth, actor: CurrentActor
) -> list[AuthEvent]:
    response.headers["Cache-Control"] = "no-store"
    locale = request_locale(request)
    return [
        replace(item, device_name=localize_device_name(item.device_name, locale))
        for item in await service.events(actor)
    ]


# nnkienn: báo các phương thức có thể dùng khi người dùng cần xác thực lại theo kênh hiện tại
@router.get("/methods")
async def sign_in_methods(
    request: Request, response: Response, service: Auth, actor: CurrentActor,
) -> SignInMethods:
    response.headers["Cache-Control"] = "no-store"
    methods = await service.sign_in_methods(actor)
    options = request.app.state.oauth.options()
    mobile = is_mobile(request)
    enabled = {
        "google": options.google,
        "apple": (options.apple or options.apple_native) if mobile else options.apple,
        "facebook": options.facebook,
    }
    reauth = [provider for provider in methods.providers if enabled.get(provider)]
    return replace(
        methods,
        reauth_providers=reauth,
        can_reauthenticate=methods.password or methods.managed or bool(reauth),
    )


# nnkienn: danh sách hồ sơ được quản lý trong hộ đã xác minh
@router.get("/managed-profiles")
async def managed_profiles(
    response: Response, service: Auth, actor: CurrentActor
) -> list[ManagedProfile]:
    response.headers["Cache-Control"] = "no-store"
    return await service.managed_profiles(actor)


# nnkienn: tạo hồ sơ gia đình mới từ phiên người quản lý
@router.post("/managed-profiles", status_code=201)
async def create_managed_profile(
    payload: ManagedProfileRequest, service: Auth, actor: CurrentActor
) -> ManagedProfile:
    return await service.create_managed_profile(actor, payload.display_name.strip())


# nnkienn: cấp mã nhập tay và QR cho đúng hồ sơ người quản lý chọn
@router.post("/managed-profiles/{profile_id}/invite")
async def invite_managed(
    profile_id: UUID, response: Response, service: Auth, actor: CurrentActor
) -> ManagedInvitation:
    response.headers["Cache-Control"] = "no-store"
    return await service.invite_managed(actor, profile_id)


# nnkienn: thu hồi toàn bộ phiên của hồ sơ được quản lý
@router.delete("/managed-profiles/{profile_id}/sessions", status_code=204)
async def revoke_managed(profile_id: UUID, service: Auth, actor: CurrentActor) -> None:
    await service.revoke_managed(actor, profile_id)


# nnkienn: xác thực lại người quản lý trước khi xóa hồ sơ
@router.post("/managed-profiles/{profile_id}/delete", status_code=204)
async def delete_managed(
    profile_id: UUID, payload: DeleteAccountRequest, service: Auth, actor: CurrentActor
) -> None:
    code = payload.code.get_secret_value() if payload.code else None
    await service.delete_managed(actor, profile_id, payload.password.get_secret_value(), code)


# nnkienn: gửi mã xác minh email mới với phản hồi đồng nhất
@router.post("/change-email", status_code=202)
async def start_email_change(
    payload: ChangeEmailRequest, service: Auth, actor: CurrentActor
) -> RegistrationResponse:
    code = payload.code.get_secret_value() if payload.code else None
    challenge = await service.start_email_change(
        actor, payload.email.casefold(), payload.password.get_secret_value(), code
    )
    return RegistrationResponse(message=CHANGE_EMAIL_MESSAGE, registration_id=challenge)


# nnkienn: xác nhận địa chỉ mới và thu hồi các phiên khác
@router.post("/change-email/verify", status_code=204)
async def confirm_email_change(
    payload: VerifyEmailRequest, service: Auth, actor: CurrentActor
) -> None:
    await service.confirm_email_change(actor, payload.registration_id, payload.code)


# nnkienn: cho chính chủ đăng xuất một thiết bị
@router.delete("/sessions/{session_id}", status_code=204)
async def revoke_session(
    session_id: UUID, response: Response, service: Auth, actor: CurrentActor
) -> None:
    await service.revoke_session(actor, session_id)
    if session_id == actor.session_id:
        clear_session(response)


# nnkienn: đăng xuất mọi thiết bị kể cả thiết bị hiện tại
@router.delete("/sessions", status_code=204)
async def revoke_all_sessions(response: Response, service: Auth, actor: CurrentActor) -> None:
    await service.revoke_all_sessions(actor)
    clear_session(response)


# nnkienn: đọc trạng thái 2FA cho giao diện bảo mật và xác thực lại
@router.get("/2fa")
async def totp_status(response: Response, service: Auth, actor: CurrentActor) -> TotpStatus:
    response.headers["Cache-Control"] = "no-store"
    return await service.totp_status(actor)


# nnkienn: tạo khóa thiết lập dùng trong một phiên và giữ ngoài cache
@router.post("/2fa/setup")
async def setup_totp(
    payload: TotpSetupRequest,
    response: Response,
    service: Auth,
    actor: CurrentActor,
) -> TotpSetupResponse:
    response.headers["Cache-Control"] = "no-store"
    secret = await service.setup_totp(actor, payload.password.get_secret_value())
    return TotpSetupResponse(secret=secret)


# nnkienn: bật TOTP và trả mã dự phòng đúng một lần
@router.post("/2fa/enable")
async def enable_totp(
    payload: MfaCodeRequest,
    response: Response,
    service: Auth,
    actor: CurrentActor,
) -> RecoveryCodesResponse:
    response.headers["Cache-Control"] = "no-store"
    codes = await service.enable_totp(actor, payload.code.get_secret_value())
    return RecoveryCodesResponse(recovery_codes=codes)


# nnkienn: gỡ TOTP khi có đầy đủ bằng chứng và chính sách cho phép
@router.post("/2fa/disable", status_code=204)
async def disable_totp(
    payload: TotpDisableRequest, service: Auth, actor: CurrentActor
) -> None:
    await service.disable_totp(
        actor,
        payload.password.get_secret_value(),
        payload.code.get_secret_value(),
    )


# nnkienn: xóa dữ liệu chính chủ và kết thúc phiên ở cả app và web
@router.post("/delete-account", status_code=204)
async def delete_account(
    payload: DeleteAccountRequest,
    response: Response,
    service: Auth,
    actor: CurrentActor,
) -> None:
    await service.delete_account(
        actor,
        payload.password.get_secret_value(),
        payload.code.get_secret_value() if payload.code else None,
    )
    clear_session(response)
    response.delete_cookie(DEVICE_COOKIE, path="/", secure=True, httponly=True, samesite="lax")
    response.headers["X-Reminders-Clear"] = "1"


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
