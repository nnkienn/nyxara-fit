import asyncio
import mimetypes
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx
from fastapi import Depends, FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.application.ai_calls import Flow, local_result
from app.application.nutrition.food_search import FoodSearch
from app.application.nutrition.meals import CatalogFood, FoodPortion
from app.application.training.exercise_retrieval import ExerciseRetriever
from app.config import FIXTURE_DIRECTORY, FOOD_CATALOG_URL, get_settings
from app.domain.errors import (
    AIQuotaExceeded,
    DomainError,
    EmailVerificationRequired,
    FoodLookupUnavailable,
    Forbidden,
    HealthConflict,
    InvalidAuthInput,
    InvalidMeal,
    InvalidPhoto,
    InvalidProfile,
    InvalidTrackingDate,
    InvalidVideoURL,
    MealConfirmationRequired,
    NotFound,
    OAuthUnavailable,
    PhotoUnavailable,
    PushUnavailable,
    RateLimited,
    TotpUnavailable,
    TrialUnavailable,
    Unauthenticated,
    UnsafeGoal,
)
from app.domain.nutrition.calories import WeightConfirmationRequired
from app.infrastructure.adapters.auth.crypto import Argon2Passwords, JWTAuthTokens
from app.infrastructure.adapters.auth.email import create_email_sender
from app.infrastructure.adapters.auth.oauth import OAuthProviders
from app.infrastructure.adapters.auth.passkeys import WebAuthnPasskeys
from app.infrastructure.adapters.auth.rate_limiter import RedisAuthLimiter
from app.infrastructure.adapters.auth.totp import EncryptedTotp
from app.infrastructure.adapters.exercises.catalog import load_catalog, seed_catalog
from app.infrastructure.adapters.llm.metrics import collect_calls
from app.infrastructure.adapters.llm.openai_compatible import (
    LocalReranker,
    OpenAICompatibleEmbedder,
    OpenAICompatibleLLM,
    backup_client,
)
from app.infrastructure.adapters.llm.photo_cache import RedisPhotoCache
from app.infrastructure.adapters.meals.catalog import load_dishes, load_foods
from app.infrastructure.adapters.meals.open_food_facts import OpenFoodFacts
from app.infrastructure.database import create_database_engine
from app.presentation.api.auth_dependencies import CurrentActor, enforce_csrf
from app.presentation.api.routes.admin import router as admin_router
from app.presentation.api.routes.admin_privacy import router as admin_privacy_router
from app.presentation.api.routes.ai_preferences import router as ai_preferences_router
from app.presentation.api.routes.auth import router as auth_router
from app.presentation.api.routes.billing import router as billing_router
from app.presentation.api.routes.coach import router as coach_router
from app.presentation.api.routes.exercise_guides import router as exercise_guides_router
from app.presentation.api.routes.health_profiles import router as health_router
from app.presentation.api.routes.meals import router as meals_router
from app.presentation.api.routes.oauth import router as oauth_router
from app.presentation.api.routes.passkeys import router as passkey_router
from app.presentation.api.routes.plans import router as plans_router
from app.presentation.api.routes.profiles import router as profiles_router
from app.presentation.api.routes.push import router as push_router
from app.presentation.api.routes.tracking import router as tracking_router
from app.presentation.api.routes.user_memory import router as user_memory_router
from app.presentation.api.routes.workouts import router as workouts_router

DOMAIN_STATUS = {
    DomainError: 400,
    EmailVerificationRequired: 403,
    HealthConflict: 409,
    FoodLookupUnavailable: 503,
    Forbidden: 403,
    InvalidAuthInput: 400,
    InvalidMeal: 422,
    InvalidPhoto: 422,
    InvalidProfile: 422,
    InvalidTrackingDate: 422,
    InvalidVideoURL: 400,
    NotFound: 404,
    OAuthUnavailable: 503,
    PhotoUnavailable: 503,
    PushUnavailable: 503,
    RateLimited: 429,
    TrialUnavailable: 409,
    TotpUnavailable: 503,
    Unauthenticated: 401,
    UnsafeGoal: 422,
    WeightConfirmationRequired: 409,
}


# nnkienn: kiểm tra cấu hình, dùng chung Postgres, Redis và bộ ký token cho API
@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    passwords = Argon2Passwords()
    totp = EncryptedTotp(settings.auth_totp_key.get_secret_value())
    engine = create_database_engine(settings)
    redis = Redis.from_url(settings.redis_url)
    limiter = RedisAuthLimiter(redis)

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
    # nnkienn: dùng chung backup_client có cầu dao lượt và trần USD cho cả chat/ảnh lẫn embedding
    backup_http = backup_client(settings, limiter) if settings.llm_backup_base_url else None
    embedding_http = (
        backup_client(settings, limiter)
        if not llm_http and settings.llm_backup_embedding_model else None
    )
    food_http = httpx.AsyncClient(
        base_url=FOOD_CATALOG_URL,
        headers={"User-Agent": f"NyxaraFit/0.1 ({settings.auth_public_web_url})"},
        timeout=httpx.Timeout(4, connect=2),
        trust_env=False,
    )
    food_search: FoodSearch | None = None
    try:
        entries = load_catalog(FIXTURE_DIRECTORY / "exercises.json")
        app.state.exercise_met = {entry.exercise.id: entry.met for entry in entries}
        app.state.food_catalog = OpenFoodFacts(food_http)
        app.state.foods = load_foods(
            FIXTURE_DIRECTORY / "foods.json", FIXTURE_DIRECTORY / "food_portions.json",
        )
        app.state.session_factory = async_sessionmaker(engine, expire_on_commit=False)
        async with app.state.session_factory.begin() as db:
            # nnkienn: đồng bộ kho bài tập (gồm tên và hướng dẫn tiếng Anh) khi khởi động API
            await seed_catalog(db, entries)
            app.state.fixture_dishes = await load_dishes(
                db, FIXTURE_DIRECTORY / "dishes.json", app.state.foods,
            )
        app.state.foods = {
            dish.id: CatalogFood(
                dish.id, dish.portions[0].item.food, dish.aliases,
                tuple(FoodPortion(serving.unit, serving.item.amount, dish.source)
                      for serving in dish.portions if serving.size == "medium"),
            )
            for dish in app.state.fixture_dishes.values()
        } | app.state.foods
        # nnkienn: gom cụm tên và tên gọi khác từ kho món để bộ lọc định danh giữ nguyên tên món
        app.state.catalog_food_names = tuple(dict.fromkeys(
            cleaned
            for food in app.state.foods.values()
            for raw in (food.label.name, *food.aliases)
            if len((cleaned := " ".join(raw.split())).split()) >= 2
        ))
        local_embedder = (OpenAICompatibleEmbedder(llm_http, settings.llm_embedding_model)
                          if llm_http else None)
        embedder = local_embedder
        if embedding_http:
            embedder = OpenAICompatibleEmbedder(
                embedding_http, settings.food_embedding_model,
                settings.llm_backup_embedding_dimensions, provider="backup",
            )
        food_search = FoodSearch(
            {key: (food.label.name, *food.aliases) for key, food in app.state.foods.items()},
            embedder, external_embedder=embedding_http is not None,
        )
        app.state.food_search = food_search
        if embedder is not None:
            # nnkienn: dựng chỉ mục món nền ngay khi khởi động để request đầu không chờ embed cả kho
            async def build_food_index():
                async with collect_calls(app.state.session_factory, settings, None):
                    return await food_search.build_index(embedder)

            food_search.index_task = asyncio.create_task(build_food_index())
        app.state.settings = settings
        app.state.vapid_key = settings.vapid_private_key()
        app.state.llm_backup = (
            OpenAICompatibleLLM(backup_http, settings.llm_backup_model, provider="backup")
            if backup_http else None
        )
        # nnkienn: khởi tạo model ảnh của API ngoài dùng chung kết nối và hạn mức ngày
        app.state.llm_backup_vision = (
            OpenAICompatibleLLM(backup_http, settings.llm_backup_vision_model, provider="backup")
            if backup_http and settings.llm_backup_vision_model else None
        )
        app.state.passwords = passwords
        app.state.totp = totp
        app.state.tokens = JWTAuthTokens(settings.auth_signing_key.get_secret_value())
        app.state.auth_limiter = limiter
        app.state.photo_cache = RedisPhotoCache(redis)
        app.state.coach_redis = redis
        app.state.oauth = OAuthProviders(settings, redis)
        app.state.passkeys = WebAuthnPasskeys(str(settings.auth_public_web_url), redis)
        app.state.email_sender = create_email_sender(settings)
        llm = OpenAICompatibleLLM(llm_http, settings.llm_chat_model) if llm_http else None
        app.state.llm = llm
        app.state.food_tracking_vision = (
            OpenAICompatibleLLM(llm_http, settings.llm_vision_model)
            if llm_http and settings.llm_vision_model else None
        )
        app.state.exercise_retriever = ExerciseRetriever(
            local_embedder, LocalReranker(rerank_http) if rerank_http else None,
        )
        yield
    finally:
        published_search = getattr(app.state, "published_food_search", None)
        if published_search is not None:
            await published_search[1].close()
        if food_search is not None:
            await food_search.close()
        await food_http.aclose()
        if llm_http:
            await llm_http.aclose()
        if rerank_http:
            await rerank_http.aclose()
        if backup_http:
            await backup_http.aclose()
        if embedding_http:
            await embedding_http.aclose()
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
    if isinstance(error, AIQuotaExceeded):
        payload["code"] = "ai_quota_exceeded"
    if isinstance(error, EmailVerificationRequired):
        payload["code"] = "email_verification_required"
    if isinstance(error, MealConfirmationRequired):
        payload["code"] = "meal_confirmation_required"
        payload["warnings"] = jsonable_encoder(error.warnings)
    if isinstance(error, WeightConfirmationRequired):
        payload["code"] = "weight_confirmation_required"
        payload["previous"] = jsonable_encoder(error.previous)
    status = next(DOMAIN_STATUS[base] for base in type(error).__mro__ if base in DOMAIN_STATUS)
    return JSONResponse(status_code=status, content=payload, headers=headers)


# nnkienn: báo vị trí dữ liệu lỗi mà không phản chiếu mật khẩu, mã hoặc token
async def handle_validation_error(request: Request, error: RequestValidationError) -> JSONResponse:
    detail = [
        {"loc": item["loc"], "msg": item["msg"], "type": item["type"]} for item in error.errors()
    ]
    return JSONResponse(status_code=422, content={"detail": detail})


# nnkienn: kiểm tra API đã khởi động
def health() -> dict[str, str]:
    return {"status": "ok"}


# nnkienn: giữ ngữ cảnh riêng cho từng request, chỉ lấy hồ sơ đích đã được use case kiểm
async def measure_ai(request: Request, actor: CurrentActor) -> AsyncIterator[None]:
    state = request.app.state
    operation = request.scope["route"].operation_id
    profile = actor.profile_id
    if operation == "createPlan":
        profile = request.path_params["profile_id"]
    async with collect_calls(state.session_factory, state.settings, profile):
        try:
            yield
        except AIQuotaExceeded:
            flows: dict[str, Flow] = {
                "sendCoachMessage": "coach", "estimateMeal": "estimate",
                "recognizeWeightPhoto": "weight_photo", "logMealPhoto": "photo",
                "readFoodLabelPhoto": "photo",
            }
            local_result(flows[operation], "quota", "quota")
            raise


# nnkienn: đăng ký endpoint, lớp kiểm tra CSRF và các bộ xử lý lỗi dùng chung
def create_app() -> FastAPI:
    api = FastAPI(
        title="Nyxara Fit", version="0.1.0", lifespan=lifespan, dependencies=[Depends(enforce_csrf)]
    )
    api.add_exception_handler(DomainError, handle_domain_error)
    api.add_exception_handler(RequestValidationError, handle_validation_error)
    api.get("/health")(health)
    api.include_router(auth_router)
    api.include_router(billing_router)
    api.include_router(oauth_router)
    api.include_router(passkey_router)
    api.include_router(profiles_router)
    api.include_router(ai_preferences_router)
    api.include_router(user_memory_router)
    api.include_router(push_router)
    api.include_router(health_router)
    measured = [Depends(measure_ai, scope="function")]
    api.include_router(plans_router, dependencies=measured)
    api.include_router(workouts_router)
    api.include_router(exercise_guides_router)
    api.include_router(coach_router, dependencies=measured)
    api.include_router(meals_router, dependencies=measured)
    api.include_router(tracking_router, dependencies=measured)
    api.include_router(admin_router)
    api.include_router(admin_privacy_router)
    mimetypes.add_type("image/webp", ".webp")
    api.mount(
        "/exercise-images",
        StaticFiles(directory=FIXTURE_DIRECTORY / "exercise-images", check_dir=False),
        name="exercise-images",
    )
    return api


app = create_app()
