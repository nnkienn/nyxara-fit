import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from app.application.authorization import authorize
from app.domain.auth import (
    Account,
    Actor,
    AuthSession,
    Challenge,
    Profile,
    RefreshToken,
    TokenPair,
    UIMode,
)
from app.domain.errors import InvalidAuthInput, NotFound, Unauthenticated
from app.domain.ports.auth import AuthRateLimiter, AuthStore, AuthTokens, EmailSender, Passwords

FORGOT_MESSAGE = "Nếu email tồn tại, chúng tôi đã gửi hướng dẫn."
REGISTER_MESSAGE = "Nếu có thể đăng ký địa chỉ này, chúng tôi đã gửi mã xác minh."
INVALID_LOGIN = "Email hoặc mật khẩu không đúng."
INVALID_CODE = "Mã xác minh không hợp lệ hoặc đã hết hạn."
INVALID_RESET = "Link đặt lại mật khẩu không hợp lệ hoặc đã hết hạn."
INVALID_SESSION = "Phiên đăng nhập không hợp lệ hoặc đã hết hạn."
ACCESS_LIFETIME = timedelta(minutes=15)


# nnkienn: băm token ngẫu nhiên trước khi tra hoặc ghi database
def token_digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


# nnkienn: thực hiện các luồng xác thực với kho phiên và bộ gửi thư
class AuthService:
    def __init__(
        self,
        store: AuthStore,
        passwords: Passwords,
        tokens: AuthTokens,
        limiter: AuthRateLimiter,
        email_sender: EmailSender,
        public_web_url: str,
    ) -> None:
        self.store = store
        self.passwords = passwords
        self.tokens = tokens
        self.limiter = limiter
        self.email_sender = email_sender
        self.public_web_url = public_web_url.rstrip("/")

    # nnkienn: tạo đăng ký và gắn mã xác minh với mật khẩu của lần đăng ký đó
    async def register(self, email: str, password: str) -> UUID:
        password_hash = await self.passwords.hash_new(password)
        challenge_id = uuid4()
        code = f"{secrets.randbelow(1_000_000):06d}"
        async with self.store.transaction():
            account = await self.store.register_account(email, password_hash)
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
                await self.store.use_challenges(account.id, now, "verify_email")
                return
            challenge.attempts += 1
        raise InvalidAuthInput(INVALID_CODE)

    # nnkienn: đăng nhập với phản hồi đồng nhất và hạn mức theo email cùng IP
    async def login(self, email: str, password: str, ip: str) -> TokenPair:
        reservation = await self.limiter.reserve_login(email, ip)
        async with self.store.transaction():
            account = await self.store.account_by_email(email, lock=True)
            password_hash = account.password_hash if account else None
            matched = await self.passwords.matches(password, password_hash)
            if not matched or account is None:
                raise Unauthenticated(INVALID_LOGIN)
            now = datetime.now(UTC)
            session = AuthSession(uuid4(), account.id, now + timedelta(days=30))
            await self.store.add(session)
            pair = await self._issue_tokens(account, session, now)
        await self.limiter.release_login(email, ip, reservation)
        return pair

    # nnkienn: băm refresh trước khi lưu và ký access cho cùng phiên
    async def _issue_tokens(
        self, account: Account, session: AuthSession, now: datetime
    ) -> TokenPair:
        raw_refresh = secrets.token_urlsafe(32)
        await self.store.add(RefreshToken(token_digest(raw_refresh), session.id))
        profile = await self.store.profile_for_user(account.id)
        return TokenPair(
            profile.id, self.tokens.issue(account, session.id, now), raw_refresh, session.expires_at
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
                return await self._issue_tokens(account, session, now)
            session.revoked_at = now
        raise Unauthenticated(INVALID_SESSION)

    # nnkienn: nạp quyền từ phiên chưa hết hạn và hồ sơ trong Postgres
    async def authenticate(self, access_token: str) -> Actor:
        user_id, session_id = self.tokens.subject(access_token)
        async with self.store.transaction():
            account = await self.store.account(user_id)
            await self._active_session(user_id, session_id)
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

    # nnkienn: kết thúc phiên hiện tại
    async def logout(self, actor: Actor) -> None:
        authorize(actor, "session", actor.profile_id)
        async with self.store.transaction():
            await self.store.account(actor.user_id, lock=True)
            session = await self._active_session(actor.user_id, actor.session_id)
            session.revoked_at = datetime.now(UTC)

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
        url = f"{self.public_web_url}/dat-lai-mat-khau#token={raw_token}"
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
            await self.store.revoke_sessions(account.id, now)

    # nnkienn: đổi mật khẩu bằng mật khẩu cũ và giữ phiên hiện tại
    async def change_password(self, actor: Actor, old_password: str, new_password: str) -> None:
        authorize(actor, "session", actor.profile_id)
        async with self.store.transaction():
            account = await self.store.account(actor.user_id, lock=True)
            await self._active_session(actor.user_id, actor.session_id)
            if account is None or not await self.passwords.matches(
                old_password, account.password_hash
            ):
                raise Unauthenticated(INVALID_LOGIN)
            account.password_hash = await self.passwords.hash_new(new_password)
            now = datetime.now(UTC)
            await self.store.use_challenges(account.id, now, "reset_password")
            await self.store.use_challenges(account.id, now, "verify_email")
            await self.store.revoke_sessions(account.id, now, keep=actor.session_id)
        if account.email and await self.limiter.reserve_email(account.email):
            await self.email_sender.send(
                account.email,
                "Mật khẩu Nyxara Fit đã đổi",
                "Mật khẩu tài khoản của bạn vừa thay đổi.",
            )

    # nnkienn: đọc hồ sơ trong phạm vi đã cấp quyền
    async def get_profile(self, actor: Actor, profile_id: UUID) -> Profile:
        authorize(actor, "read", profile_id)
        async with self.store.transaction():
            return await self._profile(profile_id)

    # nnkienn: đổi chế độ giao diện của hồ sơ trong phạm vi đã cấp quyền
    async def update_profile(self, actor: Actor, profile_id: UUID, ui_mode: UIMode) -> Profile:
        authorize(actor, "update", profile_id)
        async with self.store.transaction():
            profile = await self._profile(profile_id)
            profile.ui_mode = ui_mode
            return profile

    # nnkienn: trả hồ sơ hoặc báo cùng mã 404 khi hồ sơ không tồn tại
    async def _profile(self, profile_id: UUID) -> Profile:
        profile = await self.store.profile(profile_id)
        if profile is None:
            raise NotFound("Không tìm thấy hồ sơ.")
        return profile
