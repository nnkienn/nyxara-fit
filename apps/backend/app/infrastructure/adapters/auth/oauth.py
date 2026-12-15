import base64
import hashlib
import hmac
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
from app.domain.auth.oauth import (
    AppleEventType,
    AppleNotification,
    ExternalIdentity,
    OAuthLocale,
    OAuthPurpose,
    Provider,
)
from app.domain.errors import InvalidAuthInput, OAuthUnavailable

EXPIRES = 300
INVALID_FLOW = "Lượt xác thực không hợp lệ hoặc đã hết hạn. Vui lòng bắt đầu lại."
UNAVAILABLE = "Nhà cung cấp xác thực hiện chưa sẵn sàng."
MOBILE_RETURN = "nyxara-fit://oauth-return"
FACEBOOK_GRAPH_VERSION = "v21.0"
APPLE_EVENTS: set[AppleEventType] = {
    "consent-revoked",
    "email-disabled",
    "email-enabled",
    "account-deleted",
}

# nnkienn: tiêu thụ trạng thái chỉ khi trình duyệt hoặc app giữ đúng bằng chứng riêng
CONSUME = """
local value = redis.call('GET', KEYS[1])
if not value or cjson.decode(value).verifier_digest ~= ARGV[1] then return nil end
redis.call('DEL', KEYS[1])
return value
"""


# nnkienn: so sánh nonce trực tiếp hoặc bản băm SHA-256 hex từ iOS AuthenticationServices
def _nonce_matches(claim: object, expected: str) -> bool:
    if not isinstance(claim, str) or not claim:
        return False
    hashed = hashlib.sha256(expected.encode()).hexdigest()
    return hmac.compare_digest(claim, expected) or hmac.compare_digest(claim, hashed)


# nnkienn: giải mã phần base64url không padding trong signed_request của Meta
def _b64url_decode(segment: str) -> bytes:
    padding = "=" * (-len(segment) % 4)
    return base64.urlsafe_b64decode(segment + padding)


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
    locale: OAuthLocale = "vi"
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
    facebook: bool


# nnkienn: thực thi authorization code OAuth/OIDC, xác minh webhook và thu hồi mã Apple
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
        facebook = (
            settings.auth_facebook_app_id,
            settings.auth_facebook_app_secret.get_secret_value(),
        )
        if any(facebook) and not all(facebook):
            raise ValueError("Cần đủ AUTH_FACEBOOK_APP_ID và AUTH_FACEBOOK_APP_SECRET.")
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
            bool(self.settings.auth_facebook_app_id),
        )

    # nnkienn: xác định ứng dụng OAuth/OIDC từ cấu hình, không lấy audience do client tự cung cấp
    def _client_id(self, provider: Provider, native_apple: bool) -> str:
        if provider == "google":
            value = self.settings.auth_google_client_id
        elif provider == "facebook":
            value = self.settings.auth_facebook_app_id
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
        if provider == "facebook":
            return self.settings.auth_facebook_app_secret.get_secret_value()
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

    # nnkienn: đường callback HTTPS cố định, khai báo đúng ở Google, Apple và Meta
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
        locale: OAuthLocale = "vi",
    ) -> OAuthStart:
        if native_apple and (provider != "apple" or not mobile):
            raise InvalidAuthInput(INVALID_FLOW)
        client_id = self._client_id(provider, native_apple)
        state, verifier, nonce, pkce = (secrets.token_urlsafe(32) for _ in range(4))
        flow = OAuthFlow(
            provider,
            purpose,
            token_digest(verifier),
            nonce,
            pkce,
            mobile,
            native_apple,
            session_id,
            locale=locale,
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
        }
        if provider == "google":
            endpoint = "https://accounts.google.com/o/oauth2/v2/auth"
            challenge = base64.urlsafe_b64encode(hashlib.sha256(pkce.encode()).digest()).decode()
            params |= {
                "scope": "openid email",
                "nonce": nonce,
                "code_challenge": challenge.rstrip("="),
                "code_challenge_method": "S256",
                "prompt": "select_account",
            }
        elif provider == "facebook":
            endpoint = f"https://www.facebook.com/{FACEBOOK_GRAPH_VERSION}/dialog/oauth"
            challenge = base64.urlsafe_b64encode(hashlib.sha256(pkce.encode()).digest()).decode()
            params |= {
                "scope": "public_profile,email",
                "code_challenge": challenge.rstrip("="),
                "code_challenge_method": "S256",
            }
        else:
            endpoint = "https://appleid.apple.com/auth/authorize"
            params |= {"scope": "email", "nonce": nonce, "response_mode": "form_post"}
        return OAuthStart(state, verifier, f"{endpoint}?{urlencode(params)}", None)

    # nnkienn: xác minh mã trên server và trả về đúng web theo ngôn ngữ hoặc app đã bắt đầu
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
        if flow.mobile:
            return MOBILE_RETURN
        prefix = "/en" if flow.locale == "en" else ""
        return f"{self.web}{prefix}/auth/provider-return"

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
        apple_id_token: str | None = None,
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
            return await self._exchange(flow, apple_code, apple_id_token=apple_id_token)
        if not flow.identity or flow.failed:
            raise InvalidAuthInput(INVALID_FLOW)
        return ExternalIdentity(**flow.identity)

    # nnkienn: đổi code bằng endpoint cố định và chỉ dùng claims đã kiểm chữ ký, audience và nonce
    async def _exchange(
        self, flow: OAuthFlow, code: str, *, apple_id_token: str | None = None
    ) -> ExternalIdentity:
        provider = flow.provider
        client_id = self._client_id(provider, flow.native_apple)
        if provider == "facebook":
            return await self._exchange_facebook(flow, client_id, code)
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
        verify_native_token = bool(flow.native_apple and apple_id_token)
        try:
            async with httpx.AsyncClient(timeout=8, follow_redirects=False) as client:
                response = await client.post(url, data=data)
                response.raise_for_status()
                tokens = response.json()
            claims = await to_thread.run_sync(
                self._claims,
                provider,
                client_id,
                tokens["id_token"],
                not verify_native_token,
            )
            native_claims = (
                await to_thread.run_sync(
                    self._claims, provider, client_id, apple_id_token, True
                )
                if verify_native_token and apple_id_token
                else None
            )
        except httpx.HTTPStatusError as error:
            if error.response.status_code >= 500:
                raise OAuthUnavailable(UNAVAILABLE) from error
            raise InvalidAuthInput(INVALID_FLOW) from error
        except (KeyError, TypeError, ValueError, jwt.PyJWTError) as error:
            raise InvalidAuthInput(INVALID_FLOW) from error
        except httpx.RequestError as error:
            raise OAuthUnavailable(UNAVAILABLE) from error
        if not isinstance(claims.get("sub"), str) or not 1 <= len(claims["sub"]) <= 255:
            raise InvalidAuthInput(INVALID_FLOW)
        if native_claims is not None:
            if native_claims.get("sub") != claims["sub"] or not _nonce_matches(
                native_claims.get("nonce"), flow.nonce
            ):
                raise InvalidAuthInput(INVALID_FLOW)
        elif not _nonce_matches(claims.get("nonce"), flow.nonce):
            raise InvalidAuthInput(INVALID_FLOW)
        email_source = (
            claims
            if claims.get("email") and claims.get("email_verified") in (True, "true")
            else (native_claims or {})
        )
        email = self._normalized_email(email_source)
        refresh = tokens.get("refresh_token")
        encrypted = None
        if provider == "apple" and self.apple_cipher and isinstance(refresh, str) and refresh:
            encrypted = self.apple_cipher.encrypt(refresh.encode()).decode("ascii")
        return ExternalIdentity(provider, claims["sub"], client_id, email, encrypted)

    # nnkienn: đổi code Facebook trên server kèm PKCE và appsecret_proof, chỉ đọc id và email
    async def _exchange_facebook(
        self, flow: OAuthFlow, client_id: str, code: str
    ) -> ExternalIdentity:
        secret = self._secret("facebook", client_id)
        try:
            async with httpx.AsyncClient(timeout=8, follow_redirects=False) as client:
                token_response = await client.post(
                    f"https://graph.facebook.com/{FACEBOOK_GRAPH_VERSION}/oauth/access_token",
                    data={
                        "client_id": client_id,
                        "client_secret": secret,
                        "redirect_uri": self._callback_url("facebook"),
                        "code": code,
                        "code_verifier": flow.pkce,
                    },
                )
                token_response.raise_for_status()
                access_token = token_response.json()["access_token"]
                if not isinstance(access_token, str) or not access_token:
                    raise InvalidAuthInput(INVALID_FLOW)
                proof = hmac.new(
                    secret.encode(), access_token.encode(), hashlib.sha256
                ).hexdigest()
                profile_response = await client.get(
                    f"https://graph.facebook.com/{FACEBOOK_GRAPH_VERSION}/me",
                    params={"fields": "id,email", "appsecret_proof": proof},
                    headers={"Authorization": f"Bearer {access_token}"},
                )
                profile_response.raise_for_status()
                profile = profile_response.json()
        except httpx.HTTPStatusError as error:
            if error.response.status_code >= 500:
                raise OAuthUnavailable(UNAVAILABLE) from error
            raise InvalidAuthInput(INVALID_FLOW) from error
        except (KeyError, TypeError, ValueError) as error:
            raise InvalidAuthInput(INVALID_FLOW) from error
        except httpx.RequestError as error:
            raise OAuthUnavailable(UNAVAILABLE) from error
        subject = profile.get("id")
        if not isinstance(subject, str) or not 1 <= len(subject) <= 255:
            raise InvalidAuthInput(INVALID_FLOW)
        email = None
        if isinstance(profile.get("email"), str) and profile["email"]:
            try:
                email = validate_email(
                    profile["email"], check_deliverability=False
                ).normalized.casefold()
            except EmailNotValidError:
                email = None
        return ExternalIdentity("facebook", subject, client_id, email)

    # nnkienn: chuẩn hóa địa chỉ email đã được nhà cung cấp xác minh
    @staticmethod
    def _normalized_email(claims: dict) -> str | None:
        if claims.get("email") and claims.get("email_verified") in (True, "true"):
            try:
                return validate_email(
                    claims["email"], check_deliverability=False
                ).normalized.casefold()
            except EmailNotValidError:
                return None
        return None

    # nnkienn: tra khóa từ JWKS chính thức, không tin URL hoặc thuật toán do token chỉ định
    def _claims(
        self, provider: Provider, client_id: str, token: str, require_nonce: bool = True
    ) -> dict:
        keys = self.google_keys if provider == "google" else self.apple_keys
        issuer = (
            ["https://accounts.google.com", "accounts.google.com"]
            if provider == "google"
            else ["https://appleid.apple.com"]
        )
        required = ["exp", "iat", "sub", "nonce"] if require_nonce else ["exp", "iat", "sub"]
        key = keys.get_signing_key_from_jwt(token).key
        return jwt.decode(
            token,
            key,
            algorithms=["RS256"],
            audience=client_id,
            issuer=issuer,
            options={"require": required},
        )

    # nnkienn: xác minh signed_request HMAC-SHA256 từ webhook xóa dữ liệu hoặc gỡ quyền của Meta
    def parse_facebook_signed_request(self, signed_request: str) -> str:
        secret = self.settings.auth_facebook_app_secret.get_secret_value()
        if not self.settings.auth_facebook_app_id or not secret:
            raise OAuthUnavailable(UNAVAILABLE)
        parts = signed_request.split(".")
        if len(parts) != 2:
            raise InvalidAuthInput("Yêu cầu từ Meta không hợp lệ.")
        encoded_sig, encoded_payload = parts
        try:
            signature = _b64url_decode(encoded_sig)
            payload = json.loads(_b64url_decode(encoded_payload).decode("utf-8"))
        except (ValueError, UnicodeDecodeError) as error:
            raise InvalidAuthInput("Yêu cầu từ Meta không hợp lệ.") from error
        expected = hmac.new(
            secret.encode(), encoded_payload.encode("ascii"), hashlib.sha256
        ).digest()
        if (
            not isinstance(payload, dict)
            or payload.get("algorithm") != "HMAC-SHA256"
            or not hmac.compare_digest(signature, expected)
        ):
            raise InvalidAuthInput("Chữ ký từ Meta không hợp lệ.")
        subject = payload.get("user_id")
        if not isinstance(subject, str) or not 1 <= len(subject) <= 255:
            raise InvalidAuthInput("Thiếu định danh người dùng trong yêu cầu Meta.")
        return subject

    # nnkienn: xác minh JWT thông báo máy chủ từ Apple để đồng bộ khi người dùng thu hồi trên iOS
    async def parse_apple_notification(self, signed_payload: str) -> AppleNotification:
        audiences = [
            value
            for value in (self.settings.auth_apple_service_id, self.settings.auth_apple_app_id)
            if value
        ]
        if not audiences:
            raise OAuthUnavailable(UNAVAILABLE)
        try:
            claims = await to_thread.run_sync(
                self._apple_notification_claims, signed_payload, audiences
            )
            raw_events = claims.get("events")
            event = json.loads(raw_events) if isinstance(raw_events, str) else raw_events
        except (ValueError, TypeError, jwt.PyJWTError) as error:
            raise InvalidAuthInput("Thông báo máy chủ từ Apple không hợp lệ.") from error
        if not isinstance(event, dict):
            raise InvalidAuthInput("Thông báo máy chủ từ Apple không hợp lệ.")
        event_type = event.get("type")
        subject = event.get("sub")
        client_id = claims.get("aud")
        if (
            event_type not in APPLE_EVENTS
            or not isinstance(subject, str)
            or not 1 <= len(subject) <= 255
            or not isinstance(client_id, str)
        ):
            raise InvalidAuthInput("Thông báo máy chủ từ Apple không hợp lệ.")
        return AppleNotification(event_type, subject, client_id)

    # nnkienn: kiểm chữ ký RS256 và audience cho JWT sự kiện từ Apple
    def _apple_notification_claims(self, token: str, audiences: list[str]) -> dict:
        key = self.apple_keys.get_signing_key_from_jwt(token).key
        return jwt.decode(
            token,
            key,
            algorithms=["RS256"],
            audience=audiences,
            issuer="https://appleid.apple.com",
            options={"require": ["iat", "iss", "aud", "events"]},
        )

    # nnkienn: thu hồi mã Apple trước khi xóa bản ghi, không chặn xóa nếu Apple đã thu hồi trước đó
    async def revoke(self, identity: ExternalIdentity) -> None:
        if identity.provider != "apple":
            return
        if not identity.encrypted_refresh:
            return
        if self.apple_cipher is None:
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
                if response.status_code == 400:
                    try:
                        error_code = response.json().get("error")
                    except ValueError:
                        error_code = None
                    if error_code in ("invalid_grant", "invalid_token"):
                        return
                response.raise_for_status()
        except (InvalidToken, httpx.HTTPError) as error:
            raise OAuthUnavailable("Chưa thể thu hồi quyền Apple. Vui lòng thử lại sau.") from error
