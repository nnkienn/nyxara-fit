from unittest.mock import patch

import pytest

from app.config import Settings
from app.infrastructure.adapters.auth.email import create_email_sender


# nnkienn: hộp thư dev hiển thị nội dung thư xác minh tại local
@pytest.mark.anyio
async def test_console_delivers_to_local_terminal(capsys):
    settings = Settings(
        database_url="postgresql+psycopg://fit@localhost/fit",
        redis_url="redis://localhost",
        auth_signing_key="khoa-gia-dung-cho-bo-test-nyxara-fit",
    )
    await create_email_sender(settings).send("nam@example.org", "Xác minh", "Mã thử 123456")
    output = capsys.readouterr().out
    assert "Xác minh" in output
    assert "Mã thử 123456" in output


# nnkienn: xác nhận STARTTLS trước bước xác thực và gửi thư qua SMTP
@pytest.mark.anyio
async def test_smtp_negotiates_tls_before_login():
    settings = Settings(
        database_url="postgresql+psycopg://fit@localhost/fit",
        redis_url="redis://localhost",
        auth_signing_key="khoa-gia-dung-cho-bo-test-nyxara-fit",
        auth_public_web_url="https://fit.example.org",
        fit_controller_name="Chủ dự án Nyxara Fit",
        fit_contact_email="privacy@fit.example.org",
        auth_email_backend="smtp",
        smtp_host="smtp.example.org",
        smtp_from="fit@example.org",
        smtp_username="fit-test",
        smtp_password="smtp-test-only",
    )
    with patch("app.infrastructure.adapters.auth.email.smtplib.SMTP") as smtp:
        await create_email_sender(settings).send("nam@example.org", "Đặt lại", "Link thử")
    smtp.assert_called_once_with("smtp.example.org", 587, timeout=10)
    connection = smtp.return_value.__enter__.return_value
    assert [call[0] for call in connection.method_calls] == ["starttls", "login", "send_message"]
    message = connection.send_message.call_args.args[0]
    assert (message["To"], message["Subject"]) == ("nam@example.org", "Đặt lại")
