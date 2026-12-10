import base64
import hashlib
import json
import secrets
from dataclasses import asdict, dataclass, field
from datetime import UTC, datetime, timedelta
from urllib.parse import urlencode

import httpx
import jwt
from anyio import to_thread
from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ec import SECP256R1, EllipticCurvePrivateKey
from email_validator import EmailNotValidError, validate_email
from redis.asyncio import Redis

from app.application.auth.accounts import token_digest
from app.config import Settings
from app.domain.auth.oauth import ExternalIdentity, OAuthPurpose, Provider
from app.domain.errors import InvalidAuthInput, OAuthUnavailable

EXPIRES = 300
INVALID_FLOW = "Lượt xác thực không hợp lệ hoặc đã hết hạn. Vui lòng bắt đầu lại."
UNAVAILABLE = "Nhà cung cấp xác thực hiện chưa sẵn sàng."
MOBILE_RETURN = "nyxara-fit://oauth-return"

# nnkienn: tiêu thụ trạng thái chỉ khi trình duyệt hoặc app giữ đúng bằng chứng riêng
CONSUME = """
local value = redis.call('GET', KEYS[1])
if not value or cjson.decode(value).verifier_digest ~= ARGV[1] then return nil end
redis.call('DEL', KEYS[1])
return value
"""


# nnkienn: metadata của lượt xác thực không được tự chọn URL quay lại
@dataclass(frozen=True)
class OAuthFlow:
    provider: Provider
    purpose: OAuthPurpose
    verifier_digest: str
    nonce: str
    pkce: str
    mobile: bool
    native_apple: bool
    session_id: str | None
    identity: dict | None = field(default=None, repr=False)
    failed: bool = False


# nnkienn: bằng chứng khởi động giữ phía client bên cạnh state cấp cho nhà cung cấp
@dataclass(frozen=True)
class OAuthStart:
    state: str = field(repr=False)
    verifier: str = field(repr=False)
    authorization_url: str | None = field(repr=False)
    nonce: str | None = field(repr=False)


# nnkienn: trạng thái chính thức cho người dùng tự chọn nhà cung cấp khả dụng
@dataclass(frozen=True)
class OAuthOptions:
    google: bool
    apple: bool
    apple_native: bool


# nnkienn: thực thi authorization code OIDC và thu hồi mã Apple đã lưu
class OAuthProviders:
    def __init__(self, settings: Settings, redis: Redis) -> None:
        self.settings = settings
        self.redis = redis
        self.web = str(settings.auth_public_web_url).rstrip("/")
        self.google_keys = jwt.PyJWKClient("https://www.googleapis.com/oauth2/v3/certs", timeout=5)
        self.apple_keys = jwt.PyJWKClient("https://appleid.apple.com/auth/keys", timeout=5)
        self.apple_cipher: Fernet | None = None
        self.apple_key: EllipticCurvePrivateKey | None = None
        google = (
            settings.auth_google_client_id,
            settings.auth_google_client_secret.get_secret_value(),
        )
        if any(google) and not all(google):
            raise ValueError("Cần đủ AUTH_GOOGLE_CLIENT_ID và AUTH_GOOGLE_CLIENT_SECRET.")
        if settings.auth_apple_service_id or settings.auth_apple_app_id:
            if not all(
                (
                    settings.auth_apple_team_id,
                    settings.auth_apple_key_id,
                    settings.auth_apple_private_key.get_secret_value(),
                    settings.auth_apple_token_key.get_secret_value(),
                )
            ):
                raise ValueError("Cần Team ID, Key ID, khóa p8 và khóa mã hóa khi bật Apple.")
            if settings.auth_apple_service_id and settings.auth_public_web_url.scheme != "https":
                raise ValueError("AUTH_PUBLIC_WEB_URL phải dùng HTTPS khi bật Apple trên web.")
            try:
                key = settings.auth_apple_private_key.get_secret_value().replace("\\n", "\n")
                private_key = serialization.load_pem_private_key(key.encode(), password=None)
                if not isinstance(private_key, EllipticCurvePrivateKey) or not isinstance(
                    private_key.curve, SECP256R1
                ):
                    raise ValueError("expected EC P-256")
                self.apple_key = private_key
                self.apple_cipher = Fernet(settings.auth_apple_token_key.get_secret_value())
            except (TypeError, ValueError) as error:
                raise ValueError(
                    "Khóa AUTH_APPLE_PRIVATE_KEY hoặc AUTH_APPLE_TOKEN_KEY không hợp lệ."
                ) from error

    # nnkienn: chỉ bật nút khi đúng cấu hình của từng kênh đã được cấp
    def options(self) -> OAuthOptions:
        return OAuthOptions(
            bool(self.settings.auth_google_client_id),
            bool(self.settings.auth_apple_service_id),
            bool(self.settings.auth_apple_app_id),
        )

    # nnkienn: xác định ứng dụng OIDC từ cấu hình, không lấy audience do client tự cung cấp
    def _client_id(self, provider: Provider, native_apple: bool) -> str:
        if provider == "google":
            value = self.settings.auth_google_client_id
        else:
            value = (
                self.settings.auth_apple_app_id
                if native_apple
                else self.settings.auth_apple_service_id
            )
        if not value:
            raise OAuthUnavailable(UNAVAILABLE)
        return value

    # nnkienn: ký client secret Apple ngắn hạn cho đúng mã ứng dụng đã phát token
    def _secret(self, provider: Provider, client_id: str) -> str:
        if provider == "google":
            return self.settings.auth_google_client_secret.get_secret_value()
        if self.apple_key is None or client_id not in (
            self.settings.auth_apple_service_id,
            self.settings.auth_apple_app_id,
        ):
            raise OAuthUnavailable(UNAVAILABLE)
        now = datetime.now(UTC)
        return jwt.encode(
            {
                "iss": self.settings.auth_apple_team_id,
                "sub": client_id,
                "aud": "https://appleid.apple.com",
                "iat": now,
                "exp": now + timedelta(minutes=5),
            },
            self.apple_key,
            algorithm="ES256",
            headers={"kid": self.settings.auth_apple_key_id},
        )

    # nnkienn: đường callback HTTPS cố định, khai báo đúng ở Google và Apple
    def _callback_url(self, provider: Provider) -> str:
        return f"{self.web}/api/auth/oauth/{provider}/callback"

    # nnkienn: tạo state, nonce và PKCE rồi lưu lượt xác thực năm phút
    async def start(
        self,
        provider: Provider,
        purpose: OAuthPurpose,
        *,
        mobile: bool,
        native_apple: bool,
        session_id: str | None,
    ) -> OAuthStart:
        if native_apple and (provider != "apple" or not mobile):
            raise InvalidAuthInput(INVALID_FLOW)
        client_id = self._client_id(provider, native_apple)
        state, verifier, nonce, pkce = (secrets.token_urlsafe(32) for _ in range(4))
        flow = OAuthFlow(
            provider, purpose, token_digest(verifier), nonce, pkce, mobile, native_apple, session_id
        )
        await self.redis.set(
            f"fit:oauth:begin:{token_digest(state)}", json.dumps(asdict(flow)), ex=EXPIRES
        )
        if native_apple:
            return OAuthStart(state, verifier, None, nonce)
        params = {
            "client_id": client_id,
            "redirect_uri": self._callback_url(provider),
            "response_type": "code",
            "state": state,
            "nonce": nonce,
        }
        if provider == "google":
            endpoint = "https://accounts.google.com/o/oauth2/v2/auth"
            challenge = base64.urlsafe_b64encode(hashlib.sha256(pkce.encode()).digest()).decode()
            params |= {
                "scope": "openid email",
                "code_challenge": challenge.rstrip("="),
                "code_challenge_method": "S256",
                "prompt": "select_account",
            }
        else:
            endpoint = "https://appleid.apple.com/auth/authorize"
            params |= {"scope": "email", "response_mode": "form_post"}
        return OAuthStart(state, verifier, f"{endpoint}?{urlencode(params)}", None)

    # nnkienn: xác minh mã trên server và trả về đúng web hoặc app đã bắt đầu
    async def callback(self, provider: Provider, state: str, code: str | None) -> str:
        digest = token_digest(state)
        raw = await self.redis.getdel(f"fit:oauth:begin:{digest}")
        if raw is None:
            raise InvalidAuthInput(INVALID_FLOW)
        flow = OAuthFlow(**json.loads(raw))
        if flow.provider != provider or flow.native_apple:
            raise InvalidAuthInput(INVALID_FLOW)
        result = asdict(flow)
        if code:
            try:
                result["identity"] = asdict(await self._exchange(flow, code))
            except (OAuthUnavailable, InvalidAuthInput):
                result["failed"] = True
        else:
            result["failed"] = True
        await self.redis.set(f"fit:oauth:result:{digest}", json.dumps(result), ex=EXPIRES)
        return MOBILE_RETURN if flow.mobile else f"{self.web}/auth/provider-return"

    # nnkienn: lượt xác thực chỉ hoàn tất khi client giữ đúng verifier và đúng phiên khởi tạo
    async def complete(
        self,
        state: str,
        verifier: str,
        purpose: OAuthPurpose,
        *,
        session_id: str | None,
        mobile: bool,
        apple_code: str | None,
    ) -> ExternalIdentity:
        stage = "begin" if apple_code else "result"
        signed = await self.redis.eval(
            CONSUME, 1, f"fit:oauth:{stage}:{token_digest(state)}", token_digest(verifier)
        )
        if signed is None:
            raise InvalidAuthInput(INVALID_FLOW)
        flow = OAuthFlow(**json.loads(signed))
        if flow.purpose != purpose or flow.session_id != session_id or flow.mobile != mobile:
            raise InvalidAuthInput(INVALID_FLOW)
        if apple_code and flow.native_apple:
            return await self._exchange(flow, apple_code)
        if not flow.identity or flow.failed:
            raise InvalidAuthInput(INVALID_FLOW)
        return ExternalIdentity(**flow.identity)

    # nnkienn: đổi code bằng endpoint cố định và chỉ dùng claims đã kiểm chữ ký, audience và nonce
    async def _exchange(self, flow: OAuthFlow, code: str) -> ExternalIdentity:
        provider = flow.provider
        client_id = self._client_id(provider, flow.native_apple)
        url = (
            "https://oauth2.googleapis.com/token"
            if provider == "google"
            else "https://appleid.apple.com/auth/token"
        )
        data = {
            "client_id": client_id,
            "client_secret": self._secret(provider, client_id),
            "grant_type": "authorization_code",
            "code": code,
        }
        if not flow.native_apple:
            data["redirect_uri"] = self._callback_url(provider)
        if provider == "google":
            data["code_verifier"] = flow.pkce
        try:
            async with httpx.AsyncClient(timeout=8, follow_redirects=False) as client:
                response = await client.post(url, data=data)
                response.raise_for_status()
                tokens = response.json()
            claims = await to_thread.run_sync(self._claims, provider, client_id, tokens["id_token"])
        except httpx.HTTPStatusError as error:
            if error.response.status_code >= 500:
                raise OAuthUnavailable(UNAVAILABLE) from error
            raise InvalidAuthInput(INVALID_FLOW) from error
        except (KeyError, TypeError, ValueError, jwt.PyJWTError) as error:
            raise InvalidAuthInput(INVALID_FLOW) from error
        except httpx.RequestError as error:
            raise OAuthUnavailable(UNAVAILABLE) from error
        if claims.get("nonce") != flow.nonce or not 1 <= len(claims["sub"]) <= 255:
            raise InvalidAuthInput(INVALID_FLOW)
        email = None
        if claims.get("email") and claims.get("email_verified") in (True, "true"):
            try:
                email = validate_email(
                    claims["email"], check_deliverability=False
                ).normalized.casefold()
            except EmailNotValidError:
                email = None
        refresh = tokens.get("refresh_token")
        encrypted = None
        if provider == "apple" and self.apple_cipher and isinstance(refresh, str) and refresh:
            encrypted = self.apple_cipher.encrypt(refresh.encode()).decode("ascii")
        return ExternalIdentity(provider, claims["sub"], client_id, email, encrypted)

    # nnkienn: tra khóa từ JWKS chính thức, không tin URL hoặc thuật toán do token chỉ định
    def _claims(self, provider: Provider, client_id: str, token: str) -> dict:
        keys = self.google_keys if provider == "google" else self.apple_keys
        issuer = (
            ["https://accounts.google.com", "accounts.google.com"]
            if provider == "google"
            else ["https://appleid.apple.com"]
        )
        key = keys.get_signing_key_from_jwt(token).key
        return jwt.decode(
            token,
            key,
            algorithms=["RS256"],
            audience=client_id,
            issuer=issuer,
            options={"require": ["exp", "iat", "sub", "nonce"]},
        )

    # nnkienn: thu hồi mã Apple trước khi xóa bản ghi duy nhất có thể giải mã nó
    async def revoke(self, identity: ExternalIdentity) -> None:
        if identity.provider != "apple":
            return
        if self.apple_cipher is None or not identity.encrypted_refresh:
            raise OAuthUnavailable("Chưa thể thu hồi quyền Apple. Vui lòng thử lại sau.")
        try:
            token = self.apple_cipher.decrypt(identity.encrypted_refresh.encode()).decode()
            async with httpx.AsyncClient(timeout=8, follow_redirects=False) as client:
                response = await client.post(
                    "https://appleid.apple.com/auth/revoke",
                    data={
                        "client_id": identity.client_id,
                        "client_secret": self._secret("apple", identity.client_id),
                        "token": token,
                        "token_type_hint": "refresh_token",
                    },
                )
                response.raise_for_status()
        except (InvalidToken, httpx.HTTPError) as error:
            raise OAuthUnavailable("Chưa thể thu hồi quyền Apple. Vui lòng thử lại sau.") from error
