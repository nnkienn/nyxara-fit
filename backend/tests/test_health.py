import pytest
from httpx import ASGITransport, AsyncClient

from app.presentation.api.main import create_app, lifespan


# nnkienn: kiểm tra điểm khởi động của API
@pytest.mark.anyio
async def test_health():
    app = create_app()
    async with (
        lifespan(app),
        AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as client,
    ):
        response = await client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
