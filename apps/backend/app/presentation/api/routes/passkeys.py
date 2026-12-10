from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, Field, StringConstraints

from app.application.auth.accounts import token_digest
from app.domain.auth.accounts import MfaLogin
from app.domain.auth.passkeys import PasskeyDetails, WebAuthnJSON
from app.domain.errors import Forbidden
from app.presentation.api.auth_dependencies import Auth, CurrentActor, is_mobile, web_csrf_token
from app.presentation.api.routes.auth import SessionResponse, session_response

router = APIRouter(prefix="/auth", tags=["Passkey"])
CredentialID = Annotated[
    str, StringConstraints(min_length=1, max_length=1364, pattern=r"^[A-Za-z0-9_-]+$")
]
WebAuthnData = Annotated[str, Field(min_length=1, max_length=32768, pattern=r"^[A-Za-z0-9_-]+$")]
ClientData = Annotated[str, Field(min_length=1, max_length=8192, pattern=r"^[A-Za-z0-9_-]+$")]


# nnkienn: giới hạn dữ liệu do trình duyệt gửi khi tạo passkey
class RegistrationResponse(BaseModel):
    clientDataJSON: ClientData
    attestationObject: WebAuthnData


# nnkienn: giới hạn dữ liệu do trình duyệt gửi khi ký challenge
class AssertionResponse(BaseModel):
    clientDataJSON: ClientData
    authenticatorData: WebAuthnData
    signature: WebAuthnData
    userHandle: Annotated[str, Field(pattern=r"^[A-Za-z0-9_-]{22}$")]


# nnkienn: kiểm tra định danh WebAuthn trước khi chuyển sang bộ xác minh
class Credential(BaseModel):
    id: CredentialID
    rawId: CredentialID
    type: Literal["public-key"]


# nnkienn: nhận attestation dạng JSON theo API WebAuthn của trình duyệt
class RegistrationCredential(Credential):
    response: RegistrationResponse


# nnkienn: nhận assertion dạng JSON theo API WebAuthn của trình duyệt
class AssertionCredential(Credential):
    response: AssertionResponse


# nnkienn: nhãn passkey do chính chủ đặt hoặc lấy từ tên thiết bị
class RegisterPasskey(BaseModel):
    credential: RegistrationCredential
    name: (
        Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)] | None
    ) = None


# nnkienn: WebAuthn hiện nhận client web và giữ challenge trong đúng trình duyệt phát nó
def passkey_browser(request: Request, response: Response) -> str:
    if is_mobile(request):
        raise Forbidden("Passkey hiện hỗ trợ trên trình duyệt web.")
    response.headers["Cache-Control"] = "no-store"
    return token_digest(web_csrf_token(request))


Browser = Annotated[str, Depends(passkey_browser)]


# nnkienn: phát challenge passwordless với response giống nhau cho mọi tài khoản
@router.post("/login/passkey/options", operation_id="getPasskeyLoginOptions")
async def login_options(browser: Browser, service: Auth) -> WebAuthnJSON:
    return await service.passkey_login_options(browser)


# nnkienn: trả phiên cookie hoặc bước TOTP hiện có sau khi passkey được xác minh
@router.post(
    "/login/passkey/verify", response_model_exclude_none=True, operation_id="loginWithPasskey"
)
async def login_verify(
    payload: AssertionCredential,
    browser: Browser,
    request: Request,
    response: Response,
    service: Auth,
) -> SessionResponse | MfaLogin:
    result = await service.login_passkey(payload.model_dump(), browser)
    if isinstance(result, MfaLogin):
        return result
    return session_response(request, response, result)


# nnkienn: chỉ người đã đăng nhập gần đây được bắt đầu đăng ký
@router.post("/webauthn/register/options", operation_id="getPasskeyRegistrationOptions")
async def registration_options(
    browser: Browser, service: Auth, actor: CurrentActor
) -> WebAuthnJSON:
    return await service.passkey_registration_options(actor)


# nnkienn: passkey mới thuộc đúng phiên đã yêu cầu challenge
@router.post("/webauthn/register/verify", status_code=201, operation_id="registerPasskey")
async def register_passkey(
    payload: RegisterPasskey,
    browser: Browser,
    service: Auth,
    actor: CurrentActor,
) -> PasskeyDetails:
    return await service.register_passkey(actor, payload.credential.model_dump(), payload.name)


# nnkienn: chỉ trả metadata của passkey thuộc người dùng hiện tại
@router.get("/webauthn/credentials", operation_id="listPasskeys")
async def list_passkeys(
    response: Response, service: Auth, actor: CurrentActor
) -> list[PasskeyDetails]:
    response.headers["Cache-Control"] = "no-store"
    return await service.list_passkeys(actor)


# nnkienn: yêu cầu phiên chính chủ vừa xác thực để thu hồi passkey
@router.delete("/webauthn/credentials/{key_id}", status_code=204, operation_id="removePasskey")
async def remove_passkey(
    key_id: UUID,
    browser: Browser,
    service: Auth,
    actor: CurrentActor,
) -> None:
    await service.remove_passkey(actor, key_id)
