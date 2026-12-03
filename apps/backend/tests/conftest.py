import re

import pytest
from cryptography.fernet import Fernet
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.infrastructure.adapters.auth.totp import EncryptedTotp
from app.presentation.api.main import create_app, lifespan


# nnkienn: HTTP, Redis và psycopg dùng vòng lặp asyncio như khi chạy Uvicorn
@pytest.fixture
def anyio_backend():
    return "asyncio"


# nnkienn: hộp thư giả nhận mã cho các luồng xác thực HTTP
class TestMailbox:
    __test__ = False

    def __init__(self):
        self.messages = []

    # nnkienn: ghi thư giả để test đọc bằng chứng đã gửi
    async def send(self, to, subject, body):
        self.messages.append((to, subject, body))

    # nnkienn: lấy mã sáu số từ thư xác minh
    def code(self):
        return re.search(r"\b\d{6}\b", self.messages[-1][2]).group()

    # nnkienn: lấy token trong fragment của link đặt lại
    def reset_token(self):
        return re.search(r"#token=([A-Za-z0-9_-]+)", self.messages[-1][2]).group(1)


# nnkienn: dùng Postgres thật và rollback mọi thay đổi của từng ca
@pytest.fixture
async def auth_case():
    app = create_app()
    async with lifespan(app):
        app.state.totp = EncryptedTotp(Fernet.generate_key().decode("ascii"))
        engine = app.state.session_factory.kw["bind"]
        async with engine.connect() as connection:
            transaction = await connection.begin()
            app.state.session_factory = async_sessionmaker(
                connection, expire_on_commit=False, join_transaction_mode="create_savepoint"
            )
            mailbox = TestMailbox()
            app.state.email_sender = mailbox
            try:
                async with AsyncClient(
                    transport=ASGITransport(app=app), base_url="https://testserver"
                ) as client:
                    yield client, mailbox, connection
            finally:
                await transaction.rollback()
