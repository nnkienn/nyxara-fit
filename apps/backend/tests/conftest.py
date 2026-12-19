import asyncio
import re
from contextlib import asynccontextmanager

import pytest
from cryptography.fernet import Fernet
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.infrastructure.adapters.auth.totp import EncryptedTotp
from app.infrastructure.adapters.health.store import SQLHealthStore
from app.infrastructure.adapters.meals.estimates import SQLEstimateStore
from app.presentation.api import main as api_main
from app.presentation.api.main import create_app, lifespan


# nnkienn: chặn task nền lúc lifespan (profile_id=None) ghi ai_calls thật ra ngoài transaction test
@pytest.fixture(autouse=True)
def isolate_background_ai_calls(monkeypatch):
    real_collect = api_main.collect_calls

    # nnkienn: chỉ ghi ai_calls gắn hồ sơ trong phạm vi transaction rollback của ca test
    @asynccontextmanager
    async def guarded_collect(factory, settings, profile_id):
        if profile_id is None:
            yield
            return
        async with real_collect(factory, settings, profile_id):
            yield

    monkeypatch.setattr(api_main, "collect_calls", guarded_collect)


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


# nnkienn: dùng Postgres thật, rollback mọi thay đổi và tuần tự hoá hai phiên cùng connection
@pytest.fixture
async def auth_case(monkeypatch):
    conn_lock = asyncio.Lock()
    orig_consent = SQLHealthStore.ai_consent_names
    orig_nearest = SQLEstimateStore.nearest_usda

    # nnkienn: tránh xung đột khi nhiều phiên trong fixture dùng chung một AsyncConnection
    async def locked_consent(self, *args, **kwargs):
        async with conn_lock:
            return await orig_consent(self, *args, **kwargs)

    # nnkienn: tránh xung đột giữa TaskGroup tra USDA và kiểm đồng ý trên cùng AsyncConnection
    async def locked_nearest(self, *args, **kwargs):
        async with conn_lock:
            return await orig_nearest(self, *args, **kwargs)

    monkeypatch.setattr(SQLHealthStore, "ai_consent_names", locked_consent)
    monkeypatch.setattr(SQLEstimateStore, "nearest_usda", locked_nearest)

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
