import mimetypes
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx
from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.application.exercise_questions import ExerciseQuestions
from app.application.exercise_retrieval import ExerciseRetriever
from app.config import FIXTURE_DIRECTORY, get_settings
from app.domain.errors import (
    DomainError,
    EmailVerificationRequired,
    Forbidden,
    HealthConflict,
    InvalidAuthInput,
    InvalidProfile,
    NotFound,
    OAuthUnavailable,
    RateLimited,
    TotpUnavailable,
    Unauthenticated,
    UnsafeGoal,
)
from app.infrastructure.adapters.auth.crypto import Argon2Passwords, JWTAuthTokens
from app.infrastructure.adapters.auth.email import create_email_sender
from app.infrastructure.adapters.auth.oauth import OAuthProviders
from app.infrastructure.adapters.auth.passkeys import WebAuthnPasskeys
from app.infrastructure.adapters.auth.rate_limiter import RedisAuthLimiter
from app.infrastructure.adapters.auth.totp import EncryptedTotp
from app.infrastructure.adapters.llm.openai_compatible import (
    LocalReranker,
    OpenAICompatibleEmbedder,
    OpenAICompatibleLLM,
)
from app.infrastructure.database import create_database_engine
from app.presentation.api.auth_dependencies import enforce_csrf
from app.presentation.api.routes.admin import router as admin_router
from app.presentation.api.routes.auth import router as auth_router
from app.presentation.api.routes.exercise_guides import router as exercise_guides_router
from app.presentation.api.routes.health_profiles import router as health_router
from app.presentation.api.routes.oauth import router as oauth_router
from app.presentation.api.routes.passkeys import router as passkey_router
from app.presentation.api.routes.plans import router as plans_router
from app.presentation.api.routes.profiles import router as profiles_router
from app.presentation.api.routes.workouts import router as workouts_router

DOMAIN_STATUS = {
    EmailVerificationRequired: 403,
    HealthConflict: 409,
    Forbidden: 403,
    InvalidAuthInput: 400,
    InvalidProfile: 422,
    NotFound: 404,
    OAuthUnavailable: 503,
    RateLimited: 429,
    TotpUnavailable: 503,
    Unauthenticated: 401,
    UnsafeGoal: 422,
}


# nnkienn: kiểm tra cấu hình, dùng chung Postgres, Redis và bộ ký token cho API
@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    passwords = Argon2Passwords()
    totp = EncryptedTotp(settings.auth_totp_key.get_secret_value())
    engine = create_database_engine(settings)
    redis = Redis.from_url(settings.redis_url)
    llm_http = (
        httpx.AsyncClient(
            base_url=str(settings.llm_local_base_url),
            timeout=httpx.Timeout(25, connect=2),
            trust_env=False,
        )
        if settings.llm_local_base_url else None
    )
    rerank_http = (
        httpx.AsyncClient(
            base_url=str(settings.llm_rerank_url),
            timeout=httpx.Timeout(6, connect=1),
            trust_env=False,
        )
        if llm_http and settings.llm_rerank_url else None
    )
    try:
        app.state.settings = settings
        app.state.session_factory = async_sessionmaker(engine, expire_on_commit=False)
        app.state.passwords = passwords
        app.state.totp = totp
        app.state.tokens = JWTAuthTokens(settings.auth_signing_key.get_secret_value())
        app.state.auth_limiter = RedisAuthLimiter(redis)
        app.state.oauth = OAuthProviders(settings, redis)
        app.state.passkeys = WebAuthnPasskeys(str(settings.auth_public_web_url), redis)
        app.state.email_sender = create_email_sender(settings)
        llm = OpenAICompatibleLLM(llm_http, settings.llm_chat_model) if llm_http else None
        app.state.llm = llm
        app.state.exercise_questions = (
            ExerciseQuestions(
                llm,
                ExerciseRetriever(
                    OpenAICompatibleEmbedder(llm_http, settings.llm_embedding_model),
                    LocalReranker(rerank_http) if rerank_http else None,
                ),
                OpenAICompatibleLLM(llm_http, settings.llm_router_model)
                if settings.llm_router_model else None,
            )
            if llm_http and llm else None
        )
        yield
    finally:
        if llm_http:
            await llm_http.aclose()
        if rerank_http:
            await rerank_http.aclose()
        await redis.aclose()
        await engine.dispose()


# nnkienn: đổi lỗi nghiệp vụ sang HTTP tại một điểm
async def handle_domain_error(request: Request, error: DomainError) -> JSONResponse:
    headers = {"Cache-Control": "no-store"}
    if isinstance(error, RateLimited):
        headers["Retry-After"] = str(error.retry_after)
    if isinstance(error, Unauthenticated):
        headers["WWW-Authenticate"] = "Bearer"
    payload = {"detail": str(error)}
    if isinstance(error, EmailVerificationRequired):
        payload["code"] = "email_verification_required"
    return JSONResponse(status_code=DOMAIN_STATUS[type(error)], content=payload, headers=headers)


# nnkienn: báo vị trí dữ liệu lỗi mà không phản chiếu mật khẩu, mã hoặc token
async def handle_validation_error(request: Request, error: RequestValidationError) -> JSONResponse:
    detail = [
        {"loc": item["loc"], "msg": item["msg"], "type": item["type"]} for item in error.errors()
    ]
    return JSONResponse(status_code=422, content={"detail": detail})


# nnkienn: kiểm tra API đã khởi động
def health() -> dict[str, str]:
    return {"status": "ok"}


# nnkienn: đăng ký endpoint, lớp kiểm tra CSRF và các bộ xử lý lỗi dùng chung
def create_app() -> FastAPI:
    api = FastAPI(
        title="Nyxara Fit", version="0.1.0", lifespan=lifespan, dependencies=[Depends(enforce_csrf)]
    )
    api.add_exception_handler(DomainError, handle_domain_error)
    api.add_exception_handler(RequestValidationError, handle_validation_error)
    api.get("/health")(health)
    api.include_router(auth_router)
    api.include_router(oauth_router)
    api.include_router(passkey_router)
    api.include_router(profiles_router)
    api.include_router(health_router)
    api.include_router(plans_router)
    api.include_router(workouts_router)
    api.include_router(exercise_guides_router)
    api.include_router(admin_router)
    mimetypes.add_type("image/webp", ".webp")
    api.mount(
        "/exercise-images",
        StaticFiles(directory=FIXTURE_DIRECTORY / "exercise-images", check_dir=False),
        name="exercise-images",
    )
    return api


app = create_app()
