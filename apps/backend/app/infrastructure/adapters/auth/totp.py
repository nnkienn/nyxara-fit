import secrets
from datetime import datetime, timedelta

import pyotp
from cryptography.fernet import Fernet, InvalidToken

from app.domain.errors import TotpUnavailable


# nnkienn: mã hóa khóa TOTP và chấp nhận mỗi bước thời gian đúng một lần
class EncryptedTotp:
    def __init__(self, key: str) -> None:
        try:
            self.cipher = Fernet(key) if key else None
        except ValueError as error:
            raise ValueError("AUTH_TOTP_KEY phải là khóa Fernet hợp lệ.") from error

    # nnkienn: cho biết máy chủ có khóa mã hóa để thiết lập TOTP
    @property
    def available(self) -> bool:
        return self.cipher is not None

    # nnkienn: cấp khóa mới cho ứng dụng xác thực và lưu phiên bản đã mã hóa
    def new_secret(self) -> tuple[str, str]:
        if self.cipher is None:
            raise TotpUnavailable("Xác thực hai bước chưa được cấu hình.")
        secret = pyotp.random_base32()
        return secret, self.cipher.encrypt(secret.encode("ascii")).decode("ascii")

    # nnkienn: cho phép lệch một bước đồng hồ và từ chối bước đã dùng
    def match(self, encrypted: str, code: str, now: datetime, after: int) -> int | None:
        if self.cipher is None:
            raise TotpUnavailable("Xác thực hai bước chưa được cấu hình.")
        try:
            secret = self.cipher.decrypt(encrypted.encode("ascii")).decode("ascii")
        except InvalidToken as error:
            raise TotpUnavailable("Không thể đọc khóa xác thực của tài khoản.") from error
        if len(code) != 6 or not code.isascii() or not code.isdecimal():
            return None
        engine = pyotp.TOTP(secret)
        current = engine.timecode(now)
        for offset in (0, -1, 1):
            step = current + offset
            timestamp = now + timedelta(seconds=offset * engine.interval)
            if step > after and secrets.compare_digest(engine.at(timestamp), code):
                return step
        return None
