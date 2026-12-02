import asyncio
import smtplib
import ssl
from email.message import EmailMessage

from app.config import Settings
from app.domain.ports.auth import EmailSender


# nnkienn: hộp thư terminal chỉ dành cho môi trường local
class ConsoleEmailSender:
    async def send(self, to: str, subject: str, body: str) -> None:
        print(f"[Hộp thư dev] {subject}\n{body}", flush=True)


# nnkienn: gửi thư xác thực qua SMTP với STARTTLS
class SMTPEmailSender:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    # nnkienn: đưa thao tác SMTP ra ngoài event loop
    async def send(self, to: str, subject: str, body: str) -> None:
        settings = self.settings
        message = EmailMessage()
        message["From"] = settings.smtp_from
        message["To"] = to
        message["Subject"] = subject
        message.set_content(body)
        await asyncio.to_thread(self._send, message)

    # nnkienn: xác thực và gửi thư sau khi thiết lập TLS
    def _send(self, message: EmailMessage) -> None:
        settings = self.settings
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as smtp:
            smtp.starttls(context=ssl.create_default_context())
            smtp.login(settings.smtp_username, settings.smtp_password.get_secret_value())
            smtp.send_message(message)


# nnkienn: chọn kênh gửi thư qua cấu hình đã kiểm tra khi khởi động
def create_email_sender(settings: Settings) -> EmailSender:
    if settings.auth_email_backend == "console":
        return ConsoleEmailSender()
    return SMTPEmailSender(settings)
