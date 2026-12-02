import pytest


# nnkienn: HTTP, Redis và psycopg dùng vòng lặp asyncio như khi chạy Uvicorn
@pytest.fixture
def anyio_backend():
    return "asyncio"
