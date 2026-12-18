import re
from typing import Annotated
from urllib.parse import parse_qs

from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field, SecretStr

from app.domain.auth.accounts import MfaLogin
from app.domain.auth.oauth import DeletionStatus, OAuthLocale, OAuthPurpose, Provider
from app.domain.errors import InvalidAuthInput
from app.infrastructure.adapters.auth.oauth import OAuthOptions, OAuthProviders, OAuthStart
from app.presentation.api.auth_dependencies import DEVICE_COOKIE, Auth, CurrentActor, is_mobile
from app.presentation.api.routes.auth import (
    OpaqueToken,
    SessionResponse,
    clear_session,
    session_response,
)

router = APIRouter(prefix="/auth/oauth", tags=["Đăng nhập liên kết"])
ConfirmationCode = Annotated[str, Field(pattern=r"^[A-Za-z0-9_-]{16,64}$")]


# nnkienn: chọn Apple native chỉ khi app dùng AuthenticationServices và giữ ngôn ngữ quay lại web
class OAuthStartRequest(BaseModel):
    native_apple: bool = False
    locale: OAuthLocale = "vi"


# nnkienn: hoàn tất với bằng chứng giữ riêng ở tab web hoặc ứng dụng
class OAuthCompleteRequest(BaseModel):
    invite_code: str | None = None
    state: OpaqueToken
    verifier: OpaqueToken
    apple_code: Annotated[str, Field(min_length=1, max_length=2048)] | None = None
    apple_id_token: Annotated[str, Field(min_length=1, max_length=4096)] | None = None
    code: Annotated[SecretStr, Field(min_length=6, max_length=16)] | None = None


# nnkienn: thông báo máy chủ do Apple gửi dạng JSON chứa JWT đã ký
class AppleNotificationRequest(BaseModel):
    payload: Annotated[str, Field(min_length=1, max_length=8192)]


# nnkienn: phản hồi đúng định dạng Meta yêu cầu cho webhook xóa dữ liệu
class FacebookDeletionResponse(BaseModel):
    url: str
    confirmation_code: str


# nnkienn: tái sử dụng adapter cùng kho trạng thái Redis trong vòng đời API
def oauth_providers(request: Request) -> OAuthProviders:
    return request.app.state.oauth


OAuth = Annotated[OAuthProviders, Depends(oauth_providers)]


# nnkienn: đọc form urlencoded kích thước nhỏ cho callback Apple và webhook Meta
async def _read_form_urlencoded(
    request: Request, error_message: str, *, max_bytes: int = 16384
) -> dict[str, list[str]]:
    content_type = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if content_type != "application/x-www-form-urlencoded":
        raise InvalidAuthInput(error_message)
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > max_bytes:
            raise InvalidAuthInput(error_message)
        body.extend(chunk)
    try:
        return parse_qs(body.decode("utf-8"), max_num_fields=12)
    except (UnicodeDecodeError, ValueError) as error:
        raise InvalidAuthInput(error_message) from error


# nnkienn: giao diện chỉ đưa ra các phương thức được cấu hình
@router.get("/options")
def oauth_options(response: Response, oauth: OAuth) -> OAuthOptions:
    response.headers["Cache-Control"] = "no-store"
    return oauth.options()


# nnkienn: cấp lượt OAuth sau khi giới hạn tần suất bắt đầu theo IP
async def start_flow(
    provider: Provider,
    purpose: OAuthPurpose,
    payload: OAuthStartRequest,
    request: Request,
    response: Response,
    oauth: OAuth,
    service: Auth,
    session_id: str | None = None,
) -> OAuthStart:
    await service.limiter.reserve_login(f"oauth-start:{purpose}", service.client.ip)
    response.headers["Cache-Control"] = "no-store"
    return await oauth.start(
        provider,
        purpose,
        mobile=is_mobile(request),
        native_apple=payload.native_apple,
        session_id=session_id,
        locale=payload.locale,
    )


# nnkienn: mở lượt đăng nhập chưa có phiên, dùng xác thực OAuth/OIDC trên server
@router.post("/{provider}/start")
async def start_login(
    provider: Provider,
    payload: OAuthStartRequest,
    request: Request,
    response: Response,
    oauth: OAuth,
    service: Auth,
) -> OAuthStart:
    return await start_flow(provider, "login", payload, request, response, oauth, service)


# nnkienn: chỉ phiên vừa đăng nhập được mở lượt liên kết
@router.post("/{provider}/link")
async def start_link(
    provider: Provider,
    payload: OAuthStartRequest,
    request: Request,
    response: Response,
    oauth: OAuth,
    service: Auth,
    actor: CurrentActor,
) -> OAuthStart:
    await service.allow_identity_link(actor)
    return await start_flow(
        provider, "link", payload, request, response, oauth, service, str(actor.session_id)
    )


# nnkienn: gỡ liên kết nhà cung cấp khi phiên còn mới và còn phương thức đăng nhập khác
@router.delete("/{provider}", status_code=204)
async def unlink_provider(
    provider: Provider,
    service: Auth,
    actor: CurrentActor,
) -> None:
    await service.unlink_identity(actor, provider)


# nnkienn: chỉ chấp nhận xác thực lại bằng nhà cung cấp đã liên kết trước đó
@router.post("/{provider}/delete")
async def start_delete(
    provider: Provider,
    payload: OAuthStartRequest,
    request: Request,
    response: Response,
    oauth: OAuth,
    service: Auth,
    actor: CurrentActor,
) -> OAuthStart:
    methods = await service.sign_in_methods(actor)
    if provider not in methods.providers:
        raise InvalidAuthInput("Phương thức này chưa được liên kết với tài khoản.")
    return await start_flow(
        provider, "delete", payload, request, response, oauth, service, str(actor.session_id)
    )


# nnkienn: bằng chứng rút đồng ý không dùng để xoá tài khoản
@router.post("/{provider}/withdraw")
async def start_withdrawal(
    provider: Provider,
    payload: OAuthStartRequest,
    request: Request,
    response: Response,
    oauth: OAuth,
    service: Auth,
    actor: CurrentActor,
) -> OAuthStart:
    if provider not in (await service.sign_in_methods(actor)).providers:
        raise InvalidAuthInput("Phương thức này chưa được liên kết với tài khoản.")
    return await start_flow(
        provider, "withdraw", payload, request, response, oauth, service, str(actor.session_id)
    )


# nnkienn: trả phản hồi chuyển hướng không lưu cache và không lộ referrer sau callback
def _callback_redirect(destination: str) -> RedirectResponse:
    return RedirectResponse(
        destination,
        status_code=303,
        headers={
            "Cache-Control": "no-store",
            "Referrer-Policy": "no-referrer",
        },
    )


# nnkienn: chỉ HTTPS callback cố định từ Google, server kiểm state và PKCE
@router.get("/google/callback", include_in_schema=False)
async def google_callback(
    oauth: OAuth,
    state: OpaqueToken,
    code: Annotated[str | None, Query(max_length=2048)] = None,
) -> RedirectResponse:
    return _callback_redirect(await oauth.callback("google", state, code))


# nnkienn: chỉ HTTPS callback cố định từ Facebook, server kiểm state, PKCE và appsecret_proof
@router.get("/facebook/callback", include_in_schema=False)
async def facebook_callback(
    oauth: OAuth,
    state: OpaqueToken,
    code: Annotated[str | None, Query(max_length=2048)] = None,
) -> RedirectResponse:
    return _callback_redirect(await oauth.callback("facebook", state, code))


# nnkienn: Apple form_post chỉ đọc body nhỏ và bắt buộc state dùng một lần
@router.post("/apple/callback", include_in_schema=False)
async def apple_callback(request: Request, oauth: OAuth) -> RedirectResponse:
    form = await _read_form_urlencoded(request, "Phản hồi Apple không hợp lệ.")
    states, codes = form.get("state", []), form.get("code", [])
    if (
        len(states) != 1
        or not re.fullmatch(r"[A-Za-z0-9_-]{43}", states[0])
        or len(codes) > 1
        or any(len(code) > 2048 for code in codes)
    ):
        raise InvalidAuthInput("Phản hồi Apple không hợp lệ.")
    return _callback_redirect(await oauth.callback("apple", states[0], codes[0] if codes else None))


# nnkienn: nhận sự kiện máy chủ từ Apple (thu hồi quyền, tắt relay, xóa Apple ID)
@router.post("/apple/notifications", include_in_schema=False)
async def apple_notifications(
    payload: AppleNotificationRequest, oauth: OAuth, service: Auth
) -> dict[str, str]:
    notification = await oauth.parse_apple_notification(payload.payload)
    await service.handle_apple_notification(notification)
    return {"status": "ok"}


# nnkienn: webhook xóa dữ liệu bắt buộc của Meta trả URL và mã xác nhận công khai
@router.post("/facebook/data-deletion", include_in_schema=False)
async def facebook_data_deletion(
    request: Request, response: Response, oauth: OAuth, service: Auth
) -> FacebookDeletionResponse:
    form = await _read_form_urlencoded(request, "Yêu cầu từ Meta không hợp lệ.")
    signed = form.get("signed_request", [])
    if len(signed) != 1 or not signed[0] or len(signed[0]) > 8192:
        raise InvalidAuthInput("Yêu cầu từ Meta không hợp lệ.")
    subject = oauth.parse_facebook_signed_request(signed[0])
    code = await service.handle_facebook_deletion(subject)
    response.headers["Cache-Control"] = "no-store"
    return FacebookDeletionResponse(
        url=f"{oauth.web}/deletion-status?code={code}",
        confirmation_code=code,
    )


# nnkienn: webhook gỡ quyền ứng dụng của Meta để thu hồi các phiên đang hoạt động
@router.post("/facebook/deauthorize", include_in_schema=False)
async def facebook_deauthorize(
    request: Request, oauth: OAuth, service: Auth
) -> dict[str, str]:
    form = await _read_form_urlencoded(request, "Yêu cầu từ Meta không hợp lệ.")
    signed = form.get("signed_request", [])
    if len(signed) != 1 or not signed[0] or len(signed[0]) > 8192:
        raise InvalidAuthInput("Yêu cầu từ Meta không hợp lệ.")
    subject = oauth.parse_facebook_signed_request(signed[0])
    await service.handle_facebook_deauthorize(subject)
    return {"status": "ok"}


# nnkienn: tra cứu công khai trạng thái yêu cầu xóa dữ liệu theo mã xác nhận Meta
@router.get("/deletion-status/{code}")
async def deletion_status(
    code: ConfirmationCode, response: Response, service: Auth
) -> DeletionStatus:
    response.headers["Cache-Control"] = "no-store"
    return await service.deletion_status(code)


# nnkienn: xác minh mã nhà cung cấp hoặc bước native rồi áp cùng chính sách TOTP
@router.post("/complete", response_model_exclude_none=True)
async def complete_login(
    payload: OAuthCompleteRequest, request: Request, response: Response, oauth: OAuth, service: Auth
) -> SessionResponse | MfaLogin:
    identity = await oauth.complete(
        payload.state,
        payload.verifier,
        "login",
        session_id=None,
        mobile=is_mobile(request),
        apple_code=payload.apple_code,
        apple_id_token=payload.apple_id_token,
    )
    result = await service.login_identity(identity, payload.invite_code)
    if isinstance(result, MfaLogin):
        response.headers["Cache-Control"] = "no-store"
        return result
    return session_response(request, response, result)


# nnkienn: giữ liên kết trong cùng phiên đã dùng ở bước bắt đầu
@router.post("/complete-link", status_code=204)
async def complete_link(
    payload: OAuthCompleteRequest,
    request: Request,
    oauth: OAuth,
    service: Auth,
    actor: CurrentActor,
) -> None:
    identity = await oauth.complete(
        payload.state,
        payload.verifier,
        "link",
        session_id=str(actor.session_id),
        mobile=is_mobile(request),
        apple_code=payload.apple_code,
        apple_id_token=payload.apple_id_token,
    )
    await service.link_identity(actor, identity)


# nnkienn: hoàn tất xóa sau khi xác thực lại đúng danh tính, thu hồi cả quyền Apple
@router.post("/complete-delete", status_code=204)
async def complete_delete(
    payload: OAuthCompleteRequest,
    request: Request,
    response: Response,
    oauth: OAuth,
    service: Auth,
    actor: CurrentActor,
) -> None:
    identity = await oauth.complete(
        payload.state,
        payload.verifier,
        "delete",
        session_id=str(actor.session_id),
        mobile=is_mobile(request),
        apple_code=payload.apple_code,
        apple_id_token=payload.apple_id_token,
    )
    await service.delete_identity_account(
        actor, identity, payload.code.get_secret_value() if payload.code else None
    )
    clear_session(response)
    response.delete_cookie(DEVICE_COOKIE, path="/", secure=True, httponly=True, samesite="lax")
    response.headers["X-Reminders-Clear"] = "1"
