import hmac
import secrets
from datetime import datetime
from importlib.resources import files
from uuid import UUID

import jwt
from anyio import CapacityLimiter, to_thread
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError

from app.application.auth.accounts import ACCESS_LIFETIME, INVALID_SESSION, token_digest
from app.domain.auth.accounts import Account
from app.domain.errors import InvalidAuthInput, Unauthenticated


# nnkienn: kiểm tra danh sách chặn và băm mật khẩu bằng Argon2id
class Argon2Passwords:
    # nnkienn: chuẩn bị hash đối chứng và giới hạn số lượt Argon2 chạy cùng lúc
    def __init__(self) -> None:
        self.hasher = PasswordHasher()
        self.dummy_hash = self.hasher.hash(secrets.token_urlsafe(32))
        entry = files(__package__).joinpath("common_passwords.sha256")
        self.common_digests = frozenset(entry.read_text(encoding="ascii").splitlines())
        self.workers = CapacityLimiter(4)

    # nnkienn: kiểm tra quy tắc mật khẩu mới trước khi băm
    async def hash_new(self, password: str) -> str:
        if len(password) < 8:
            raise InvalidAuthInput("Mật khẩu cần ít nhất 8 ký tự.")
        if token_digest(password.casefold()) in self.common_digests:
            raise InvalidAuthInput("Mật khẩu quá phổ biến. Vui lòng chọn mật khẩu khác.")
        return await to_thread.run_sync(self.hasher.hash, password, limiter=self.workers)

    # nnkienn: giữ cùng chi phí kiểm tra khi tài khoản không tồn tại
    async def matches(self, password: str, password_hash: str | None) -> bool:
        try:
            await to_thread.run_sync(
                self.hasher.verify, password_hash or self.dummy_hash, password, limiter=self.workers
            )
        except VerificationError:
            return False
        return password_hash is not None


# nnkienn: phát JWT HS256 và dùng HMAC để bảo vệ mã sáu số
class JWTAuthTokens:
    # nnkienn: tách khoá ký access khỏi khoá băm mã xác minh
    def __init__(self, key: str) -> None:
        self.key = key.encode()
        self.code_key = hmac.digest(self.key, b"nyxara-fit-email-code", "sha256")

    # nnkienn: access token 15 phút, chỉ chứa định danh và vai trò
    def issue(self, account: Account, session_id: UUID, now: datetime) -> str:
        return jwt.encode(
            {
                "sub": str(account.id),
                "sid": str(session_id),
                "role": account.role,
                "iat": now,
                "exp": now + ACCESS_LIFETIME,
            },
            self.key,
            algorithm="HS256",
        )

    # nnkienn: bắt buộc chữ ký HS256 và kiểm tra định danh của phiên
    def subject(self, token: str) -> tuple[UUID, UUID]:
        try:
            claims = jwt.decode(
                token,
                self.key,
                algorithms=["HS256"],
                options={"require": ["sub", "sid", "role", "iat", "exp"]},
            )
            return UUID(str(claims["sub"])), UUID(str(claims["sid"]))
        except (jwt.InvalidTokenError, ValueError) as error:
            raise Unauthenticated(INVALID_SESSION) from error

    # nnkienn: băm mã ngắn với khoá riêng, tách theo lần đăng ký
    def code_digest(self, challenge_id: UUID, code: str) -> str:
        return hmac.digest(self.code_key, f"{challenge_id}:{code}".encode(), "sha256").hex()
