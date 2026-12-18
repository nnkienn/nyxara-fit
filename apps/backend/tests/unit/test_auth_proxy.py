import httpx
import pytest
from fastapi import FastAPI, Request
from uvicorn.middleware.proxy_headers import ProxyHeadersMiddleware

from app.domain.errors import DomainError, EmailVerificationRequired, Forbidden, RateLimited
from app.presentation.api.auth_dependencies import (
    auth_client,
    device_label,
    localize_device_name,
    request_locale,
)
from app.presentation.api.main import handle_domain_error


# nnkienn: chỉ tin forwarded-for từ peer đã khai báo trong Uvicorn
@pytest.mark.anyio
@pytest.mark.parametrize(("peer", "expected", "prefix"), [
    ("192.0.2.4", "203.0.113.19", "203.0.113.0/24"),
    ("198.51.100.4", "198.51.100.4", "198.51.100.0/24"),
])
async def test_auth_client_uses_only_trusted_forwarded_ip(peer, expected, prefix):
    app = FastAPI()

    # nnkienn: đọc cùng dữ liệu IP mà AuthService nhận từ dependency thật
    @app.get("/")
    def ip(request: Request):
        client = auth_client(request)
        return {"ip": client.ip, "prefix": client.ip_prefix}

    proxy_app = ProxyHeadersMiddleware(app, trusted_hosts="192.0.2.4")
    transport = httpx.ASGITransport(app=proxy_app, client=(peer, 43210))
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        result = await client.get("/", headers={"X-Forwarded-For": "203.0.113.19"})
    assert result.json() == {"ip": expected, "prefix": prefix}


# nnkienn: tên thiết bị gồm trình duyệt và hệ điều hành, không nhầm Chrome với Safari
@pytest.mark.parametrize(("agent", "mobile", "expected"), [
    ("", True, "Ứng dụng"),
    (
        "Mozilla/5.0 (X11; Linux x86_64) Chrome/120.0.0.0 Safari/537.36",
        False, "Chrome trên Linux",
    ),
    (
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) "
        "Version/17.0 Mobile/15E148 Safari/604.1",
        False, "Safari trên iPhone",
    ),
    (
        "Mozilla/5.0 (Linux; Android 14) Chrome/120.0.0.0 Mobile Safari/537.36",
        True, "Chrome trên Android",
    ),
    (
        "Mozilla/5.0 (Windows NT 10.0) Edg/120.0.0.0 Chrome/120.0.0.0 Safari/537.36",
        False, "Edge trên Windows",
    ),
])
def test_device_label_names_browser_and_platform(agent, mobile, expected):
    assert device_label(agent, mobile=mobile) == expected


# nnkienn: kiểm tra nhãn thiết bị và chuyển đổi ngôn ngữ theo Accept-Language
def test_device_label_and_localize_respect_locale():
    ua = "Mozilla/5.0 (X11; Linux x86_64) Chrome/120.0.0.0 Safari/537.36"
    assert device_label(ua, mobile=False, locale="en") == "Chrome on Linux"
    assert device_label("", mobile=True, locale="en") == "App"
    assert localize_device_name("Chrome trên Linux", "en") == "Chrome on Linux"
    assert localize_device_name("Chrome on Linux", "vi") == "Chrome trên Linux"
    assert localize_device_name("Ứng dụng · iPhone", "en") == "App · iPhone"
    assert localize_device_name("Trình duyệt · Linux", "en") == "Browser · Linux"
    req_en = Request({"type": "http", "headers": [(b"accept-language", b"en-US,en;q=0.9")]})
    req_vi = Request({"type": "http", "headers": [(b"accept-language", b"vi-VN,vi;q=0.9")]})
    assert request_locale(req_en) == "en"
    assert request_locale(req_vi) == "vi"


# nnkienn: lớp lỗi mới kế thừa mã và header của lớp gần nhất đã khai báo
@pytest.mark.anyio
async def test_domain_error_subclasses_use_nearest_status():
    # nnkienn: mô phỏng lớp lỗi mới có nhiều cấp kế thừa
    class VerifyManagedEmail(EmailVerificationRequired):
        pass

    # nnkienn: mô phỏng lớp lỗi mới giữ thông tin Retry-After
    class ManagedLoginLimited(RateLimited):
        pass

    app = FastAPI()
    app.add_exception_handler(DomainError, handle_domain_error)

    # nnkienn: chạy bộ điều phối lỗi qua cùng luồng FastAPI như API thật
    @app.get("/{kind}")
    def fail(kind: str):
        raise {
            "verification": VerifyManagedEmail("Cần xác minh email."),
            "forbidden": Forbidden("Từ chối."),
            "rate": ManagedLoginLimited(60),
            "generic": DomainError("Yêu cầu chưa hợp lệ."),
        }[kind]

    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        verification = await client.get("/verification")
        forbidden = await client.get("/forbidden")
        rate = await client.get("/rate")
        generic = await client.get("/generic")
    assert verification.status_code == forbidden.status_code == 403
    assert verification.json()["code"] == "email_verification_required"
    assert rate.status_code == 429 and rate.headers["Retry-After"] == "60"
    assert generic.status_code == 400
