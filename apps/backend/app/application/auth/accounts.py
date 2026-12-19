import hashlib
import secrets
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from app.application.auth.authorization import admin_sections_for, authorize
from app.application.billing import record_invite, reward_invite
from app.application.health.profile import HEALTH_CONSENT_VERSION
from app.domain.auth.accounts import (
    Account,
    Actor,
    AuthClient,
    AuthEvent,
    AuthEventKind,
    AuthSession,
    Challenge,
    Locale,
    ManagedInvitation,
    ManagedProfile,
    MfaLogin,
    Profile,
    RefreshToken,
    SessionDetails,
    TokenPair,
    TotpFactor,
    TotpStatus,
    UIMode,
    WebDestination,
    is_staff,
)
from app.domain.auth.oauth import (
    AppleNotification,
    DeletionStatus,
    ExternalIdentity,
    IdentityRevoker,
    Provider,
    SignInMethods,
)
from app.domain.auth.passkeys import (
    INVALID_PASSKEY_LOGIN,
    Passkey,
    PasskeyDetails,
    PasskeyVerifier,
    WebAuthnJSON,
)
from app.domain.errors import Forbidden, InvalidAuthInput, NotFound, Unauthenticated
from app.domain.ports.auth import (
    AuthRateLimiter,
    AuthStore,
    AuthTokens,
    EmailSender,
    Passwords,
    TotpCodes,
)
from app.domain.ports.meals import PhotoReviewStore

FORGOT_MESSAGE = "Nếu email tồn tại, chúng tôi đã gửi hướng dẫn."
REGISTER_MESSAGE = "Nếu có thể đăng ký địa chỉ này, chúng tôi đã gửi mã xác minh."
INVALID_LOGIN = "Email hoặc mật khẩu không đúng."
INVALID_CODE = "Mã xác minh không hợp lệ hoặc đã hết hạn."
INVALID_RESET = "Link đặt lại mật khẩu không hợp lệ hoặc đã hết hạn."
INVALID_SESSION = "Phiên đăng nhập không hợp lệ hoặc đã hết hạn."
INVALID_MFA = "Mã xác thực sai, đã được dùng hoặc đã hết hạn."
CHANGE_EMAIL_MESSAGE = "Nếu địa chỉ có thể sử dụng, chúng tôi đã gửi mã xác minh."
ACCESS_LIFETIME = timedelta(minutes=15)
MFA_LIFETIME = timedelta(minutes=5)
PAIRING_NAMESPACE = UUID("e89843a4-1e4b-466a-9596-95444fee1c1d")
INVALID_PAIRING = "Mã đăng nhập không hợp lệ, đã dùng hoặc đã hết hạn."


# nnkienn: băm token ngẫu nhiên trước khi tra hoặc ghi database
def token_digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


# nnkienn: thực hiện các luồng xác thực với kho phiên và bộ gửi thư
class AuthService:
    # nnkienn: nạp metadata đã chuẩn hóa của yêu cầu cho nhật ký và cảnh báo
    def __init__(
        self,
        store: AuthStore,
        passwords: Passwords,
        tokens: AuthTokens,
        limiter: AuthRateLimiter,
        email_sender: EmailSender,
        public_web_url: str,
        totp: TotpCodes,
        client: AuthClient,
        identities: IdentityRevoker,
        passkeys: PasskeyVerifier,
    ) -> None:
        self.store = store
        self.passwords = passwords
        self.tokens = tokens
        self.limiter = limiter
        self.email_sender = email_sender
        self.public_web_url = public_web_url.rstrip("/")
        self.totp = totp
        self.client = client
        self.identity_revoker = identities
        self.passkeys = passkeys

    # nnkienn: ghi hành vi xác thực mà bỏ mật khẩu, mã và token
    async def _audit(self, user_id: UUID, kind: AuthEventKind) -> None:
        await self.store.record_event(
            user_id,
            AuthEvent(
                uuid4(),
                kind,
                datetime.now(UTC),
                self.client.ip_prefix,
                self.client.device_name,
            ),
        )

    # nnkienn: tạo đăng ký và gắn mã xác minh với mật khẩu của lần đăng ký đó
    async def register(
        self, email: str, password: str, invite_code: str | None = None,
    ) -> UUID:
        password_hash = await self.passwords.hash_new(password)
        challenge_id = uuid4()
        code = f"{secrets.randbelow(1_000_000):06d}"
        async with self.store.transaction():
            account, created = await self.store.register_account(email, password_hash)
            if created:
                await record_invite(self.store, account, invite_code)
                await self._audit(account.id, "registered")
            if account.email_verified or not await self.limiter.reserve_email(email):
                return challenge_id
            await self.store.add(
                Challenge(
                    challenge_id,
                    account.id,
                    "verify_email",
                    self.tokens.code_digest(challenge_id, code),
                    datetime.now(UTC) + timedelta(minutes=15),
                    password_hash,
                )
            )
        await self.email_sender.send(
            email,
            "Xác minh email Nyxara Fit",
            f"Mã xác minh của bạn là {code}. Hết hạn sau 15 phút.",
        )
        return challenge_id

    # nnkienn: xác minh email và giữ đúng số lượt nhập sai trong giao dịch
    async def verify_email(self, challenge_id: UUID, code: str) -> None:
        async with self.store.transaction():
            challenge = await self.store.challenge(challenge_id, "verify_email")
            if challenge is None:
                raise InvalidAuthInput(INVALID_CODE)
            account = await self.store.account(challenge.user_id, lock=True)
            challenge = await self.store.challenge(challenge_id, "verify_email")
            now = datetime.now(UTC)
            if (
                account is None
                or account.email_verified
                or challenge is None
                or challenge.used_at is not None
                or challenge.expires_at <= now
                or challenge.attempts >= 5
                or challenge.pending_password_hash is None
            ):
                raise InvalidAuthInput(INVALID_CODE)
            if secrets.compare_digest(
                challenge.digest, self.tokens.code_digest(challenge_id, code)
            ):
                if challenge.pending_password_hash != account.password_hash:
                    account.password_hash = challenge.pending_password_hash
                    await self.store.revoke_sessions(account.id, now)
                account.email_verified = True
                await reward_invite(self.store, account, now)
                await self.store.use_challenges(account.id, now, "verify_email")
                return
            challenge.attempts += 1
        raise InvalidAuthInput(INVALID_CODE)

    # nnkienn: đăng nhập với phản hồi đồng nhất và hạn mức theo email cùng IP
    async def login(self, email: str, password: str) -> TokenPair | MfaLogin:
        reservation = await self.limiter.reserve_login(email, self.client.ip)
        result: TokenPair | MfaLogin | None = None
        async with self.store.transaction():
            account = await self.store.account_by_email(email, lock=True)
            password_hash = account.password_hash if account else None
            matched = await self.passwords.matches(password, password_hash)
            if account is not None:
                if matched:
                    result = await self._after_first_factor(account, datetime.now(UTC))
                else:
                    await self._audit(account.id, "login_failed")
        if result is None:
            raise Unauthenticated(INVALID_LOGIN)
        await self.limiter.release_login(email, self.client.ip, reservation)
        return result

    # nnkienn: áp dụng cùng chính sách 2FA cho các phương thức đăng nhập
    async def _after_first_factor(self, account: Account, now: datetime) -> TokenPair | MfaLogin:
        factor = await self.store.totp_factor(account.id)
        if factor is None or factor.last_step is None:
            return await self._start_session(account, now)
        raw = secrets.token_urlsafe(32)
        await self.store.add(
            Challenge(
                uuid4(),
                account.id,
                "mfa_login",
                token_digest(raw),
                now + MFA_LIFETIME,
            )
        )
        return MfaLogin(raw)

    # nnkienn: đăng nhập theo subject và yêu cầu liên kết rõ ràng khi email đã tồn tại
    async def login_identity(
        self, identity: ExternalIdentity, invite_code: str | None = None,
    ) -> TokenPair | MfaLogin:
        async with self.store.transaction():
            account = await self.store.identity_account(identity)
            if account is None:
                if identity.email is None:
                    raise InvalidAuthInput("Nhà cung cấp chưa xác minh địa chỉ email của bạn.")
                account = await self.store.create_identity_account(identity.email)
                if account is None:
                    raise InvalidAuthInput(
                        "Hãy đăng nhập bằng phương thức hiện tại rồi liên kết trong mục Bảo mật."
                    )
                await self._add_identity(account, identity)
                await record_invite(self.store, account, invite_code)
                await reward_invite(self.store, account, datetime.now(UTC))
                await self._audit(account.id, "registered")
            elif identity.provider == "apple" and identity.encrypted_refresh:
                await self.store.update_identity_credentials(account.id, identity)
            return await self._after_first_factor(account, datetime.now(UTC))

    # nnkienn: phát challenge cho passkey khám phá mà không hỏi định danh người dùng
    async def passkey_login_options(self, browser: str) -> WebAuthnJSON:
        await self.limiter.limit_passkey("login-options", self.client.ip)
        return await self.passkeys.login_options(browser)

    # nnkienn: cập nhật bộ đếm và áp cùng chính sách cấp phiên và TOTP như mật khẩu
    async def login_passkey(self, credential: WebAuthnJSON, browser: str) -> TokenPair | MfaLogin:
        await self.limiter.limit_passkey("login-verify", self.client.ip)
        credential_id, challenge = await self.passkeys.login_proof(credential, browser)
        async with self.store.transaction():
            account = await self.store.passkey_account(credential_id)
            key = await self.store.passkey(credential_id) if account else None
            if (
                account is None
                or not account.email_verified
                or key is None
                or key.user_id != account.id
            ):
                raise Unauthenticated(INVALID_PASSKEY_LOGIN)
            try:
                key.sign_count = self.passkeys.verify_login(credential, challenge, key)
            except Unauthenticated:
                await self._audit(account.id, "login_failed")
            else:
                now = datetime.now(UTC)
                key.last_used_at = now
                return await self._after_first_factor(account, now)
        raise Unauthenticated(INVALID_PASSKEY_LOGIN)

    # nnkienn: đăng ký passkey chỉ dành cho tài khoản email đã xác minh và phiên mới
    async def _passkey_owner(self, actor: Actor) -> tuple[Account, list[Passkey]]:
        account = await self.store.account(actor.user_id, lock=True)
        await self._recent_session(actor)
        if account is None or not account.email or not account.email_verified:
            raise Forbidden("Bạn cần xác minh email trước khi thêm passkey.")
        keys = await self.store.passkeys(account.id)
        if len(keys) >= 10:
            raise InvalidAuthInput("Tài khoản đã có tối đa 10 passkey.")
        return account, keys

    # nnkienn: phát cấu hình tạo passkey thuộc đúng phiên vừa xác thực
    async def passkey_registration_options(self, actor: Actor) -> WebAuthnJSON:
        authorize(actor, "session", actor.profile_id)
        await self.limiter.limit_passkey("register-options", self.client.ip)
        async with self.store.transaction():
            account, keys = await self._passkey_owner(actor)
            return await self.passkeys.registration_options(
                account.id, account.email or "", keys, actor.session_id
            )

    # nnkienn: xác minh chứng thực rồi lưu credential và nhật ký trong cùng giao dịch
    async def register_passkey(
        self,
        actor: Actor,
        credential: WebAuthnJSON,
        name: str | None,
    ) -> PasskeyDetails:
        authorize(actor, "session", actor.profile_id)
        await self.limiter.limit_passkey("register-verify", self.client.ip)
        async with self.store.transaction():
            account, _ = await self._passkey_owner(actor)
            credential_id, public_key, count = await self.passkeys.verify_registration(
                credential, actor.session_id
            )
            key = Passkey(
                uuid4(),
                account.id,
                credential_id,
                public_key,
                count,
                name or self.client.device_name,
                datetime.now(UTC),
            )
            if not await self.store.add_passkey(key):
                raise InvalidAuthInput("Passkey này đã được đăng ký.")
            await self._audit(account.id, "passkey_added")
            return PasskeyDetails.from_key(key)

    # nnkienn: trả metadata của passkey cho đúng tài khoản có phiên còn hiệu lực
    async def list_passkeys(self, actor: Actor) -> list[PasskeyDetails]:
        authorize(actor, "session", actor.profile_id)
        async with self.store.transaction():
            await self._active_session(actor.user_id, actor.session_id)
            keys = await self.store.passkeys(actor.user_id)
            return [PasskeyDetails.from_key(key) for key in keys]

    # nnkienn: thu hồi credential và ngăn challenge TOTP đang chờ hoàn tất đăng nhập
    async def remove_passkey(self, actor: Actor, key_id: UUID) -> None:
        authorize(actor, "session", actor.profile_id)
        async with self.store.transaction():
            await self.store.account(actor.user_id, lock=True)
            await self._recent_session(actor)
            if not await self.store.remove_passkey(actor.user_id, key_id):
                raise NotFound("Không tìm thấy passkey.")
            await self.store.use_challenges(actor.user_id, datetime.now(UTC), "mfa_login")
            await self._audit(actor.user_id, "passkey_removed")

    # nnkienn: yêu cầu phiên vừa xác thực trước khi bắt đầu liên kết nhà cung cấp
    async def allow_identity_link(self, actor: Actor) -> None:
        authorize(actor, "session", actor.profile_id)
        async with self.store.transaction():
            await self._recent_session(actor)

    # nnkienn: chỉ liên kết vào đúng tài khoản đã đăng nhập gần đây
    async def link_identity(self, actor: Actor, identity: ExternalIdentity) -> None:
        authorize(actor, "session", actor.profile_id)
        async with self.store.transaction():
            await self._recent_session(actor)
            account = await self.store.account(actor.user_id, lock=True)
            if account is None or not account.email_verified:
                raise Forbidden("Bạn cần xác minh email trước khi liên kết.")
            if identity.email:
                owner = await self.store.account_by_email(identity.email)
                if owner is not None and owner.id != account.id:
                    raise InvalidAuthInput("Danh tính này thuộc tài khoản khác.")
            await self._add_identity(account, identity)
            await self._audit(account.id, "provider_linked")

    # nnkienn: chỉ cho gỡ liên kết khi phiên còn mới và còn ít nhất một cách đăng nhập khác
    async def unlink_identity(self, actor: Actor, provider: Provider) -> None:
        authorize(actor, "session", actor.profile_id)
        async with self.store.transaction():
            await self._recent_session(actor)
            account = await self.store.account(actor.user_id, lock=True)
            if account is None:
                raise Unauthenticated(INVALID_SESSION)
            identities = await self.store.identities(account.id)
            target = next((item for item in identities if item.provider == provider), None)
            if target is None:
                raise NotFound("Phương thức này chưa được liên kết với tài khoản.")
            if account.password_hash is None and len(identities) <= 1:
                raise InvalidAuthInput("Cần giữ lại ít nhất một phương thức đăng nhập.")
            await self.identity_revoker.revoke(target)
            await self.store.remove_identity(account.id, provider)
            await self._audit(account.id, "provider_unlinked")

    # nnkienn: đồng bộ sự kiện từ máy chủ Apple khi người dùng thu hồi quyền hoặc xóa Apple ID
    async def handle_apple_notification(self, notification: AppleNotification) -> None:
        if notification.event_type in ("email-disabled", "email-enabled"):
            return
        async with self.store.transaction():
            user_id = await self.store.clear_identity_refresh("apple", notification.subject)
            if user_id is None:
                return
            now = datetime.now(UTC)
            await self.store.revoke_sessions(user_id, now)
            await self._audit(user_id, "sessions_revoked")

    # nnkienn: xử lý webhook xóa dữ liệu Meta và cấp mã tra cứu công khai không kèm PII
    async def handle_facebook_deletion(self, subject: str) -> str:
        confirmation_code = secrets.token_urlsafe(16)
        now = datetime.now(UTC)
        async with self.store.transaction():
            user_id = await self.store.identity_user_id("facebook", subject)
            if user_id is None:
                await self.store.record_deletion_request(
                    confirmation_code, "facebook", "not_found", now
                )
                return confirmation_code
            account = await self.store.account(user_id, lock=True)
            identities = await self.store.identities(user_id)
            if account is not None and account.password_hash is None and len(identities) <= 1:
                await self._delete_account(user_id)
            else:
                await self.store.remove_identity(user_id, "facebook")
                await self.store.revoke_sessions(user_id, now)
                await self._audit(user_id, "provider_unlinked")
            await self.store.record_deletion_request(
                confirmation_code, "facebook", "completed", now
            )
            return confirmation_code

    # nnkienn: thu hồi các phiên đang mở khi người dùng gỡ quyền ứng dụng trên Facebook
    async def handle_facebook_deauthorize(self, subject: str) -> None:
        async with self.store.transaction():
            user_id = await self.store.identity_user_id("facebook", subject)
            if user_id is None:
                return
            await self.store.revoke_sessions(user_id, datetime.now(UTC))
            await self._audit(user_id, "sessions_revoked")

    # nnkienn: trả trạng thái yêu cầu xóa dữ liệu theo mã xác nhận công khai
    async def deletion_status(self, confirmation_code: str) -> DeletionStatus:
        async with self.store.transaction():
            record = await self.store.deletion_request(confirmation_code)
            if record is None:
                raise NotFound("Không tìm thấy mã yêu cầu xóa dữ liệu.")
            return record

    # nnkienn: phiên cũ hoặc phiên bootstrap của quản trị viên cần đăng nhập lại
    async def _recent_session(self, actor: Actor) -> AuthSession:
        session = await self._active_session(actor.user_id, actor.session_id)
        if (
            session.created_at is None
            or datetime.now(UTC) - session.created_at > MFA_LIFETIME
            or (is_staff(actor.role) and not session.mfa_verified)
        ):
            raise Forbidden("Hãy đăng nhập lại rồi thực hiện thao tác trong vòng 5 phút.")
        return session

    # nnkienn: Apple phải có mã thu hồi ngay tại thời điểm liên kết
    async def _add_identity(self, account: Account, identity: ExternalIdentity) -> None:
        if identity.provider == "apple" and not identity.encrypted_refresh:
            raise InvalidAuthInput("Apple chưa cấp quyền có thể thu hồi. Vui lòng đăng nhập lại.")
        if not await self.store.add_identity(account.id, identity):
            raise InvalidAuthInput("Phương thức đăng nhập này đã được liên kết.")

    # nnkienn: cho giao diện tự chọn đúng loại xác thực lại của tài khoản
    # nnkienn: trả phương thức đăng nhập, cờ 2FA và quyền gỡ liên kết do backend xác định
    async def sign_in_methods(self, actor: Actor) -> SignInMethods:
        authorize(actor, "session", actor.profile_id)
        async with self.store.transaction():
            await self._active_session(actor.user_id, actor.session_id)
            account = await self.store.account(actor.user_id)
            if account is None:
                raise Unauthenticated(INVALID_SESSION)
            identities = await self.store.identities(account.id)
            factor = await self.store.totp_factor(account.id)
            providers = [identity.provider for identity in identities]
            has_password = account.password_hash is not None
            managed = account.email is None
            return SignInMethods(
                has_password,
                managed,
                providers,
                can_unlink_provider=has_password or len(providers) > 1,
                two_factor_enabled=bool(factor and factor.last_step is not None),
                reauth_providers=list(providers),
                can_reauthenticate=has_password or managed or bool(providers),
            )

    # nnkienn: hoàn tất đăng nhập hai bước đúng một lần dưới khóa tài khoản
    async def login_mfa(self, raw: str, code: str) -> TokenPair:
        digest = token_digest(raw)
        result = None
        async with self.store.transaction():
            challenge = await self.store.challenge(digest, "mfa_login")
            if challenge is None:
                raise Unauthenticated(INVALID_MFA)
            account = await self.store.account(challenge.user_id, lock=True)
            challenge = await self.store.challenge(digest, "mfa_login")
            now = datetime.now(UTC)
            if (
                account is None
                or challenge is None
                or challenge.used_at is not None
                or challenge.expires_at <= now
                or challenge.attempts >= 5
            ):
                raise Unauthenticated(INVALID_MFA)
            key = f"mfa-login:{account.id}"
            reservation = await self.limiter.reserve_login(key, self.client.ip)
            factor = await self.store.totp_factor(account.id)
            if factor is not None and await self._consume_factor(factor, code, now):
                challenge.used_at = now
                result = await self._start_session(account, now, mfa_verified=True)
            else:
                challenge.attempts += 1
                await self._audit(account.id, "login_failed")
        if result is None:
            raise Unauthenticated(INVALID_MFA)
        await self.limiter.release_login(key, self.client.ip, reservation)
        return result

    # nnkienn: dùng chung việc cấp phiên sau mật khẩu và sau khi xác thực hai bước
    async def _start_session(
        self,
        account: Account,
        now: datetime,
        *,
        mfa_verified: bool = False,
        lifetime: timedelta = timedelta(days=30),
    ) -> TokenPair:
        digest = token_digest(self.client.device_id.hex)
        new_device = await self.store.is_new_device(account.id, digest)
        session = AuthSession(
            uuid4(),
            account.id,
            now + lifetime,
            device_name=self.client.device_name,
            created_at=now,
            last_seen_at=now,
            mfa_verified=mfa_verified,
            device_digest=digest,
        )
        await self.store.add(session)
        await self._audit(account.id, "login_succeeded")
        if new_device and account.email_verified and account.email:
            if await self.limiter.reserve_email(account.email):
                await self.email_sender.send(
                    account.email,
                    "Đăng nhập mới vào Nyxara Fit",
                    f"Tài khoản vừa đăng nhập từ {self.client.device_name}. "
                    "Nếu đây không phải bạn, hãy vào Bảo mật tài khoản để đăng xuất thiết bị đó.",
                )
        return replace(
            await self._issue_tokens(account, session, now), device_id=self.client.device_id
        )

    # nnkienn: băm refresh trước khi lưu và ký access cho cùng phiên
    async def _issue_tokens(
        self, account: Account, session: AuthSession, now: datetime
    ) -> TokenPair:
        raw_refresh = secrets.token_urlsafe(32)
        await self.store.add(RefreshToken(token_digest(raw_refresh), session.id))
        profile = await self.store.profile_for_user(account.id)
        return TokenPair(
            profile.id,
            self.tokens.issue(account, session.id, now),
            raw_refresh,
            session.expires_at,
            mfa_enrollment_required=is_staff(account.role) and not session.mfa_verified,
            managed_profile=account.email is None,
        )

    # nnkienn: xoay refresh một lần và thu hồi cả phiên nếu token cũ xuất hiện lại
    async def refresh(self, raw_token: str) -> TokenPair:
        digest = token_digest(raw_token)
        async with self.store.transaction():
            token = await self.store.refresh_token(digest)
            session = await self.store.session(token.session_id) if token else None
            if session is None:
                raise Unauthenticated(INVALID_SESSION)
            account = await self.store.account(session.user_id, lock=True)
            token = await self.store.refresh_token(digest)
            session = await self.store.session(session.id)
            now = datetime.now(UTC)
            if (
                account is None
                or token is None
                or session is None
                or session.revoked_at is not None
                or session.expires_at <= now
            ):
                raise Unauthenticated(INVALID_SESSION)
            if token.used_at is None:
                token.used_at = now
                session.last_seen_at = now
                return await self._issue_tokens(account, session, now)
            session.revoked_at = now
            await self._audit(account.id, "refresh_reused")
        raise Unauthenticated(INVALID_SESSION)

    # nnkienn: nạp quyền từ phiên chưa hết hạn và hồ sơ trong Postgres
    async def authenticate(self, access_token: str) -> Actor:
        user_id, session_id = self.tokens.subject(access_token)
        async with self.store.transaction():
            account = await self.store.account(user_id)
            session = await self._active_session(user_id, session_id)
            if account is None:
                raise Unauthenticated(INVALID_SESSION)
            profile = await self.store.profile_for_user(user_id)
            return Actor(
                user_id,
                session_id,
                profile.id,
                account.email_verified,
                await self.store.managed_profile_ids(user_id),
                has_email=account.email is not None,
                role=account.role,
                mfa_verified=session.mfa_verified,
            )

    # nnkienn: kiểm tra access còn trỏ đến phiên của đúng chủ tài khoản
    async def _active_session(self, user_id: UUID, session_id: UUID) -> AuthSession:
        session = await self.store.session(session_id)
        if (
            session is None
            or session.user_id != user_id
            or session.revoked_at is not None
            or session.expires_at <= datetime.now(UTC)
        ):
            raise Unauthenticated(INVALID_SESSION)
        return session

    # nnkienn: chỉ trả phiên chính chủ và chỉ rõ phiên đang dùng
    async def sessions(self, actor: Actor) -> list[SessionDetails]:
        authorize(actor, "session", actor.profile_id)
        async with self.store.transaction():
            await self._active_session(actor.user_id, actor.session_id)
            sessions = await self.store.active_sessions(actor.user_id, datetime.now(UTC))
            events = await self.store.recent_events(actor.user_id)
            latest_ip: dict[str, str] = {}
            for event in events:
                if event.device_name and event.ip_prefix and event.device_name not in latest_ip:
                    latest_ip[event.device_name] = event.ip_prefix
            any_ip = next((event.ip_prefix for event in events if event.ip_prefix), None)
            details = []
            for session in sessions:
                original = session.device_name
                if session.id == actor.session_id and original != self.client.device_name:
                    session.device_name = self.client.device_name
                prefix = any_ip if len(sessions) == 1 else (
                    latest_ip.get(original or "") or latest_ip.get(self.client.device_name)
                )
                details.append(SessionDetails(
                    session.id, session.device_name, session.created_at, session.last_seen_at,
                    session.expires_at, session.id == actor.session_id, prefix,
                ))
            return details

    # nnkienn: chỉ cho chính chủ đọc các sự kiện xác thực của tài khoản
    async def events(self, actor: Actor) -> list[AuthEvent]:
        authorize(actor, "session", actor.profile_id)
        async with self.store.transaction():
            await self._active_session(actor.user_id, actor.session_id)
            return await self.store.recent_events(actor.user_id)

    # nnkienn: người quản lý đã xác minh email xem các hồ sơ thuộc hộ mình
    async def managed_profiles(self, actor: Actor) -> list[ManagedProfile]:
        authorize(actor, "family", actor.profile_id)
        async with self.store.transaction():
            await self._active_session(actor.user_id, actor.session_id)
            return await self.store.managed_profiles(actor.user_id, HEALTH_CONSENT_VERSION)

    # nnkienn: tạo hồ sơ không cần email cho người thân
    async def create_managed_profile(self, actor: Actor, name: str) -> ManagedProfile:
        authorize(actor, "family", actor.profile_id)
        async with self.store.transaction():
            await self.store.account(actor.user_id, lock=True)
            await self._active_session(actor.user_id, actor.session_id)
            return await self.store.create_managed_profile(actor.user_id, name)

    # nnkienn: kiểm quyền quản lý lần nữa trong giao dịch ghi
    async def _managed_account(self, actor: Actor, profile_id: UUID) -> Account:
        authorize(actor, "managed_account", profile_id)
        await self._active_session(actor.user_id, actor.session_id)
        account = await self.store.managed_account(actor.user_id, profile_id)
        if account is None:
            raise NotFound("Không tìm thấy hồ sơ được quản lý.")
        return account

    # nnkienn: chỉ giữ lời mời mới nhất, QR và mã nhập tay cùng hết hạn sau 15 phút
    async def invite_managed(self, actor: Actor, profile_id: UUID) -> ManagedInvitation:
        authorize(actor, "managed_account", profile_id)
        await self.limiter.reserve_login(f"managed-invite:{actor.user_id}", self.client.ip)
        async with self.store.transaction():
            account = await self._managed_account(actor, profile_id)
            now = datetime.now(UTC)
            expires_at = now + timedelta(minutes=15)
            await self.store.clear_managed_invites(account.id, now)
            for _ in range(10):
                code = f"{secrets.randbelow(1_000_000):06d}"
                token = secrets.token_urlsafe(32)
                if await self.store.add_managed_invite(
                    account.id,
                    self.tokens.code_digest(PAIRING_NAMESPACE, code),
                    token_digest(token),
                    expires_at,
                ):
                    return ManagedInvitation(code, token, expires_at)
            raise InvalidAuthInput("Chưa cấp được mã đăng nhập. Vui lòng thử lại.")

    # nnkienn: cùng một bằng chứng ghép máy cho đăng nhập và xác thực lại
    def _invite_digest(self, code: str) -> str:
        return (
            self.tokens.code_digest(PAIRING_NAMESPACE, code)
            if len(code) == 6
            else token_digest(code)
        )

    # nnkienn: cấp phiên 180 ngày đúng một lần cho mã QR hoặc mã nhập tay
    async def login_managed(self, code: str) -> TokenPair:
        reservation = await self.limiter.reserve_login("managed-login", self.client.ip)
        digest = self._invite_digest(code)
        async with self.store.transaction():
            user_id = await self.store.managed_invite(digest, datetime.now(UTC))
            if user_id is None:
                raise Unauthenticated(INVALID_PAIRING)
            account = await self.store.account(user_id, lock=True)
            now = datetime.now(UTC)
            if (
                account is None
                or account.email is not None
                or await self.store.managed_invite(digest, now, consume=True) != user_id
            ):
                raise Unauthenticated(INVALID_PAIRING)
            pair = await self._start_session(account, now, lifetime=timedelta(days=180))
        await self.limiter.release_login("managed-login", self.client.ip, reservation)
        return pair

    # nnkienn: đăng xuất mọi thiết bị của hồ sơ trong hộ và thu hồi lời mời chưa dùng
    async def revoke_managed(self, actor: Actor, profile_id: UUID) -> None:
        async with self.store.transaction():
            account = await self._managed_account(actor, profile_id)
            now = datetime.now(UTC)
            await self.store.clear_managed_invites(account.id, now)
            await self.store.revoke_sessions(account.id, now)
            await self._audit(account.id, "sessions_revoked")

    # nnkienn: xác thực lại người quản lý trước khi xóa dữ liệu hồ sơ thuộc hộ
    async def delete_managed(
        self, actor: Actor, profile_id: UUID, password: str, code: str | None
    ) -> None:
        authorize(actor, "managed_account", profile_id)
        await self.limiter.reserve_login(f"delete-managed:{actor.user_id}", self.client.ip)
        async with self.store.transaction():
            await self._reauthenticate(actor, password, code)
            account = await self._managed_account(actor, profile_id)
            await self.store.delete_account(account.id)

    # nnkienn: thu hồi một phiên thuộc chính chủ và chặn đua với refresh
    async def revoke_session(self, actor: Actor, session_id: UUID) -> None:
        authorize(actor, "session", actor.profile_id)
        async with self.store.transaction():
            await self.store.account(actor.user_id, lock=True)
            current = await self._active_session(actor.user_id, actor.session_id)
            session = current if current.id == session_id else await self.store.session(session_id)
            if session is None or session.user_id != actor.user_id:
                raise NotFound("Không tìm thấy phiên đăng nhập.")
            if session.revoked_at is None:
                session.revoked_at = datetime.now(UTC)
                await self._audit(actor.user_id, "sessions_revoked")

    # nnkienn: thu hồi mọi phiên của chính chủ trong cùng giao dịch
    async def revoke_all_sessions(self, actor: Actor) -> None:
        authorize(actor, "session", actor.profile_id)
        async with self.store.transaction():
            await self.store.account(actor.user_id, lock=True)
            await self._active_session(actor.user_id, actor.session_id)
            await self.store.revoke_sessions(actor.user_id, datetime.now(UTC))
            await self._audit(actor.user_id, "sessions_revoked")

    # nnkienn: xác thực lại trước khi xóa tài khoản và thu hồi phiên bằng cascade
    async def delete_account(self, actor: Actor, password: str, code: str | None) -> None:
        authorize(actor, "session", actor.profile_id)
        await self.limiter.reserve_login(f"delete-account:{actor.user_id}", self.client.ip)
        async with self.store.transaction():
            account = await self._reauthenticate(actor, password, code)
            await self._delete_account(account.id)

    # nnkienn: xác nhận OAuth của cùng tài khoản trước khi xóa
    async def delete_identity_account(
        self, actor: Actor, identity: ExternalIdentity, code: str | None
    ) -> None:
        authorize(actor, "session", actor.profile_id)
        await self.limiter.reserve_login(f"delete-account:{actor.user_id}", self.client.ip)
        async with self.store.transaction():
            await self._reauthenticate_identity(actor, identity, code)
            await self._delete_account(actor.user_id)

    # nnkienn: đối chiếu tài khoản liên kết và yếu tố thứ hai trong cùng giao dịch
    async def _reauthenticate_identity(
        self, actor: Actor, identity: ExternalIdentity, code: str | None,
    ) -> None:
        account = await self.store.account(actor.user_id, lock=True)
        await self._active_session(actor.user_id, actor.session_id)
        if account is None or not any(
            linked.provider == identity.provider and linked.subject == identity.subject
            for linked in await self.store.identities(actor.user_id)
        ):
            raise InvalidAuthInput(
                "Hãy xác minh bằng phương thức đã liên kết với tài khoản này."
            )
        await self._require_current_factor(actor.user_id, code)

    # nnkienn: chỉ chính chủ xác thực lại mới xoá dữ liệu, giữ nguyên tài khoản và phiên
    async def withdraw_consent(
        self, actor: Actor, profile_id: UUID, photos: PhotoReviewStore, *,
        password: str | None = None, code: str | None = None,
        identity: ExternalIdentity | None = None, pairing: str | None = None,
    ) -> None:
        authorize(actor, "withdraw_consent", profile_id)
        scope = "managed-login" if pairing else f"withdraw:{actor.user_id}"
        reservation = await self.limiter.reserve_login(scope, self.client.ip)
        async with self.store.transaction():
            if identity:
                await self._reauthenticate_identity(actor, identity, code)
            elif pairing:
                account = await self.store.account(actor.user_id, lock=True)
                await self._active_session(actor.user_id, actor.session_id)
                if (
                    account is None or account.email is not None
                    or await self.store.managed_invite(
                        self._invite_digest(pairing), datetime.now(UTC), consume=True,
                    ) != actor.user_id
                ):
                    raise InvalidAuthInput(INVALID_PAIRING)
            elif password:
                await self._reauthenticate(actor, password, code)
            else:
                raise InvalidAuthInput(INVALID_LOGIN)
            await self.store.reset_profile(profile_id)
            await photos.clear_profile(profile_id)
        await self.limiter.release_login(scope, self.client.ip, reservation)

    # nnkienn: thu hồi quyền Apple trước khi xóa bản ghi mã hóa duy nhất
    async def _delete_account(self, user_id: UUID) -> None:
        for identity in await self.store.identities(user_id):
            await self.identity_revoker.revoke(identity)
        await self.store.delete_account(user_id)

    # nnkienn: xác thực lại trong giao dịch trước khi thay đổi danh tính hoặc xóa tài khoản
    async def _reauthenticate(self, actor: Actor, password: str, code: str | None) -> Account:
        account = await self.store.account(actor.user_id, lock=True)
        await self._active_session(actor.user_id, actor.session_id)
        if account is None or not await self.passwords.matches(password, account.password_hash):
            raise InvalidAuthInput("Mật khẩu hiện tại không đúng.")
        await self._require_current_factor(account.id, code)
        return account

    # nnkienn: yêu cầu thêm mã một lần nếu tài khoản đã bật xác thực hai bước
    async def _require_current_factor(self, user_id: UUID, code: str | None) -> None:
        factor = await self.store.totp_factor(user_id)
        if factor is not None and factor.last_step is not None:
            if not code or not await self._consume_factor(factor, code, datetime.now(UTC)):
                raise InvalidAuthInput(INVALID_MFA)

    # nnkienn: gửi mã xác minh địa chỉ mới sau khi xác thực lại chính chủ
    async def start_email_change(
        self, actor: Actor, email: str, password: str, code: str | None
    ) -> UUID:
        authorize(actor, "session", actor.profile_id)
        await self.limiter.reserve_login(f"email-change:{actor.user_id}", self.client.ip)
        challenge_id = uuid4()
        verification = f"{secrets.randbelow(1_000_000):06d}"
        async with self.store.transaction():
            account = await self._reauthenticate(actor, password, code)
            now = datetime.now(UTC)
            if email == account.email or await self.store.account_by_email(email) is not None:
                return challenge_id
            if not await self.limiter.reserve_email(email):
                return challenge_id
            await self.store.use_challenges(account.id, now, "change_email")
            await self.store.add(
                Challenge(
                    challenge_id,
                    account.id,
                    "change_email",
                    self.tokens.code_digest(challenge_id, verification),
                    now + timedelta(minutes=15),
                    target_email=email,
                )
            )
        await self.email_sender.send(
            email,
            "Xác minh email mới Nyxara Fit",
            f"Mã xác minh của bạn là {verification}. Hết hạn sau 15 phút.",
        )
        return challenge_id

    # nnkienn: dùng mã một lần, thông báo email cũ và thu hồi các phiên khác
    async def confirm_email_change(self, actor: Actor, challenge_id: UUID, code: str) -> None:
        authorize(actor, "session", actor.profile_id)
        previous_email: str | None = None
        changed = False
        async with self.store.transaction():
            account = await self.store.account(actor.user_id, lock=True)
            await self._active_session(actor.user_id, actor.session_id)
            challenge = await self.store.challenge(challenge_id, "change_email")
            now = datetime.now(UTC)
            if (
                account is None
                or challenge is None
                or challenge.user_id != actor.user_id
                or challenge.target_email is None
                or challenge.used_at is not None
                or challenge.expires_at <= now
                or challenge.attempts >= 5
            ):
                raise InvalidAuthInput(INVALID_CODE)
            if secrets.compare_digest(
                challenge.digest, self.tokens.code_digest(challenge_id, code)
            ):
                previous_email = account.email
                changed = await self.store.replace_email(account.id, challenge.target_email)
                await self.store.use_challenges(account.id, now, "change_email")
                if changed:
                    await reward_invite(self.store, account, now)
                    for purpose in ("reset_password", "verify_email", "mfa_login"):
                        await self.store.use_challenges(account.id, now, purpose)
                    await self.store.revoke_sessions(account.id, now, keep=actor.session_id)
                    await self._audit(account.id, "email_changed")
            else:
                challenge.attempts += 1
        if not changed:
            raise InvalidAuthInput(INVALID_CODE)
        if previous_email:
            await self.email_sender.send(
                previous_email,
                "Email Nyxara Fit đã đổi",
                "Email đăng nhập của bạn vừa thay đổi. Hãy liên hệ hỗ trợ nếu đây không phải bạn.",
            )

    # nnkienn: đọc trạng thái thiết lập mà không trả khóa hoặc mã dự phòng
    async def totp_status(self, actor: Actor) -> TotpStatus:
        authorize(actor, "session", actor.profile_id)
        async with self.store.transaction():
            await self._active_session(actor.user_id, actor.session_id)
            factor = await self.store.totp_factor(actor.user_id)
            return TotpStatus(
                factor is not None and factor.last_step is not None,
                self.totp.available and actor.email_verified,
                is_staff(actor.role),
            )

    # nnkienn: xác thực mật khẩu trước khi cấp khóa TOTP và ràng buộc với phiên đang dùng
    async def setup_totp(self, actor: Actor, password: str) -> str:
        authorize(actor, "session", actor.profile_id)
        await self.limiter.reserve_login(f"totp-setup:{actor.user_id}", self.client.ip)
        async with self.store.transaction():
            account = await self.store.account(actor.user_id, lock=True)
            await self._active_session(actor.user_id, actor.session_id)
            if account is None or not await self.passwords.matches(password, account.password_hash):
                raise InvalidAuthInput("Mật khẩu hiện tại không đúng.")
            if not account.email_verified:
                raise Forbidden("Bạn cần xác minh email trước khi bật xác thực hai bước.")
            factor = await self.store.totp_factor(account.id)
            if factor is not None and factor.last_step is not None:
                raise InvalidAuthInput("Xác thực hai bước đã được bật.")
            secret, encrypted = self.totp.new_secret()
            expires_at = datetime.now(UTC) + MFA_LIFETIME
            if factor is None:
                await self.store.add(
                    TotpFactor(account.id, encrypted, actor.session_id, expires_at)
                )
            else:
                factor.encrypted_secret = encrypted
                factor.setup_session_id = actor.session_id
                factor.setup_expires_at = expires_at
            return secret

    # nnkienn: xác nhận sở hữu ứng dụng tạo mã, lưu mã dự phòng và thu hồi phiên cũ
    async def enable_totp(self, actor: Actor, code: str) -> list[str]:
        authorize(actor, "session", actor.profile_id)
        await self.limiter.reserve_login(f"totp-enable:{actor.user_id}", self.client.ip)
        async with self.store.transaction():
            await self.store.account(actor.user_id, lock=True)
            session = await self._active_session(actor.user_id, actor.session_id)
            factor = await self.store.totp_factor(actor.user_id)
            now = datetime.now(UTC)
            if (
                factor is None
                or factor.setup_session_id != actor.session_id
                or factor.setup_expires_at is None
                or factor.setup_expires_at <= now
            ):
                raise InvalidAuthInput("Phiên thiết lập đã hết hạn. Vui lòng thiết lập lại.")
            step = self.totp.match(factor.encrypted_secret, code, now, -1)
            if step is None:
                raise InvalidAuthInput(INVALID_MFA)
            factor.last_step = step
            factor.setup_session_id = None
            factor.setup_expires_at = None
            session.mfa_verified = True
            codes = [secrets.token_urlsafe(12) for _ in range(10)]
            await self.store.add_recovery_codes(
                actor.user_id, [token_digest(code) for code in codes]
            )
            await self.store.revoke_sessions(actor.user_id, now, keep=actor.session_id)
            await self._audit(actor.user_id, "totp_enabled")
            return codes

    # nnkienn: xác nhận cả hai yếu tố trước khi gỡ TOTP khỏi tài khoản thường
    async def disable_totp(self, actor: Actor, password: str, code: str) -> None:
        authorize(actor, "session", actor.profile_id)
        await self.limiter.reserve_login(f"totp-disable:{actor.user_id}", self.client.ip)
        async with self.store.transaction():
            account = await self.store.account(actor.user_id, lock=True)
            session = await self._active_session(actor.user_id, actor.session_id)
            if account is None or not await self.passwords.matches(password, account.password_hash):
                raise InvalidAuthInput("Mật khẩu hiện tại không đúng.")
            if is_staff(account.role):
                raise Forbidden("Quản trị viên cần duy trì xác thực hai bước.")
            factor = await self.store.totp_factor(account.id)
            now = datetime.now(UTC)
            if factor is None or not await self._consume_factor(factor, code, now):
                raise InvalidAuthInput(INVALID_MFA)
            await self.store.delete_totp_factor(account.id)
            await self.store.use_challenges(account.id, now, "mfa_login")
            await self.store.revoke_sessions(account.id, now, keep=actor.session_id)
            session.mfa_verified = False
            await self._audit(account.id, "totp_disabled")
        if account.email and await self.limiter.reserve_email(account.email):
            await self.email_sender.send(
                account.email, "Bảo mật Nyxara Fit", "Xác thực hai bước của bạn vừa được tắt."
            )

    # nnkienn: chấp nhận bước TOTP mới hoặc tiêu thụ mã dự phòng dạng băm
    async def _consume_factor(self, factor: TotpFactor, code: str, now: datetime) -> bool:
        if factor.last_step is None:
            return False
        if len(code) == 16:
            return await self.store.consume_recovery_code(factor.user_id, token_digest(code))
        step = self.totp.match(factor.encrypted_secret, code, now, factor.last_step)
        if step is None:
            return False
        factor.last_step = step
        return True

    # nnkienn: phát link đặt lại mật khẩu, giữ chung phản hồi cho mọi địa chỉ
    async def forgot_password(self, email: str) -> None:
        if not await self.limiter.reserve_email(email):
            return
        raw_token = secrets.token_urlsafe(32)
        async with self.store.transaction():
            account = await self.store.account_by_email(email, lock=True)
            if account is None:
                return
            await self.store.add(
                Challenge(
                    uuid4(),
                    account.id,
                    "reset_password",
                    token_digest(raw_token),
                    datetime.now(UTC) + timedelta(minutes=30),
                )
            )
        url = f"{self.public_web_url}/reset-password#token={raw_token}"
        await self.email_sender.send(
            email, "Đặt lại mật khẩu Nyxara Fit", f"Link hết hạn sau 30 phút: {url}"
        )

    # nnkienn: dùng link một lần, đổi mật khẩu và thu hồi toàn bộ phiên
    async def reset_password(self, raw_token: str, password: str) -> None:
        digest = token_digest(raw_token)
        async with self.store.transaction():
            challenge = await self.store.challenge(digest, "reset_password")
            if challenge is None:
                raise InvalidAuthInput(INVALID_RESET)
            account = await self.store.account(challenge.user_id, lock=True)
            challenge = await self.store.challenge(digest, "reset_password")
            now = datetime.now(UTC)
            if (
                account is None
                or challenge is None
                or challenge.used_at is not None
                or challenge.expires_at <= now
            ):
                raise InvalidAuthInput(INVALID_RESET)
            account.password_hash = await self.passwords.hash_new(password)
            await self.store.use_challenges(account.id, now, "reset_password")
            await self.store.use_challenges(account.id, now, "verify_email")
            await self.store.use_challenges(account.id, now, "mfa_login")
            await self.store.use_challenges(account.id, now, "change_email")
            await self.store.revoke_sessions(account.id, now)
            await self._audit(account.id, "password_reset")

    # nnkienn: đổi mật khẩu bằng mật khẩu cũ và giữ phiên hiện tại
    async def change_password(self, actor: Actor, old_password: str, new_password: str) -> None:
        authorize(actor, "session", actor.profile_id)
        await self.limiter.reserve_login(f"password-change:{actor.user_id}", self.client.ip)
        async with self.store.transaction():
            account = await self.store.account(actor.user_id, lock=True)
            await self._active_session(actor.user_id, actor.session_id)
            if account is None or not await self.passwords.matches(
                old_password, account.password_hash
            ):
                raise InvalidAuthInput("Mật khẩu hiện tại không đúng.")
            account.password_hash = await self.passwords.hash_new(new_password)
            now = datetime.now(UTC)
            await self.store.use_challenges(account.id, now, "reset_password")
            await self.store.use_challenges(account.id, now, "verify_email")
            await self.store.use_challenges(account.id, now, "mfa_login")
            await self.store.use_challenges(account.id, now, "change_email")
            await self.store.revoke_sessions(account.id, now, keep=actor.session_id)
            await self._audit(account.id, "password_changed")
        if account.email and await self.limiter.reserve_email(account.email):
            await self.email_sender.send(
                account.email,
                "Mật khẩu Nyxara Fit đã đổi",
                "Mật khẩu tài khoản của bạn vừa thay đổi.",
            )

    # nnkienn: xác định điểm đến web theo vai trò và trạng thái xác thực hai bước
    def web_destination(self, actor: Actor) -> WebDestination:
        authorize(actor, "session", actor.profile_id)
        if not is_staff(actor.role):
            return "/app"
        if not actor.mfa_verified:
            return "/account/security"
        sections = admin_sections_for(actor)
        if "content" in sections:
            return "/admin"
        return "/admin/privacy"

    # nnkienn: đọc hồ sơ trong phạm vi đã cấp quyền
    async def get_profile(self, actor: Actor, profile_id: UUID) -> Profile:
        authorize(actor, "read", profile_id)
        async with self.store.transaction():
            return await self._profile(profile_id)

    # nnkienn: đổi chế độ giao diện hoặc ngôn ngữ của hồ sơ trong phạm vi đã cấp quyền
    async def update_profile(
        self, actor: Actor, profile_id: UUID, ui_mode: UIMode | None = None,
        locale: Locale | None = None,
    ) -> Profile:
        authorize(actor, "update", profile_id)
        async with self.store.transaction():
            profile = await self._profile(profile_id)
            if ui_mode is not None:
                profile.ui_mode = ui_mode
            if locale is not None:
                profile.locale = locale
            return profile

    # nnkienn: trả hồ sơ hoặc báo cùng mã 404 khi hồ sơ không tồn tại
    async def _profile(self, profile_id: UUID) -> Profile:
        profile = await self.store.profile(profile_id)
        if profile is None:
            raise NotFound("Không tìm thấy hồ sơ.")
        return profile
