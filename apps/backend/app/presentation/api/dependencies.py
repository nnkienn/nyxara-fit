# nnkienn: nối các use case với adapter theo request
from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import Depends, Request

from app.application.health.ai_preferences import AIBackup, AIPreferences
from app.application.health.profile import HealthProfileService
from app.application.health.user_memory import UserMemoryService
from app.application.nutrition.estimates import DishEstimator
from app.application.nutrition.food_search import FoodSearch
from app.application.nutrition.meals import CatalogFood, FoodPortion, MealService
from app.application.privacy import PrivacyAdminService
from app.application.push import PushService
from app.application.tracking.logs import TrackingService
from app.application.training.exercise_guidance import ExerciseGuidanceService
from app.application.training.today_workout import TodayWorkoutService
from app.application.training.training_plan import TrainingPlanService
from app.application.training.video_review import VideoReviewService
from app.domain.health.profile import DataController
from app.domain.training.plan_store import PlanStore
from app.infrastructure.adapters.health.store import SQLHealthStore
from app.infrastructure.adapters.meals.catalog import approved_dishes, export_catalog
from app.infrastructure.adapters.meals.estimates import SQLEstimateStore
from app.infrastructure.adapters.meals.store import SQLMealStore
from app.infrastructure.adapters.privacy.store import SQLPrivacyAdminStore
from app.infrastructure.adapters.push.push import public_push_key
from app.infrastructure.adapters.push.push_store import SQLPushStore
from app.infrastructure.adapters.tracking.store import SQLTrackingStore


# nnkienn: chia sẻ kho sức khỏe giữa các service trong cùng request
async def health_store(request: Request) -> AsyncIterator[PlanStore]:
    async with request.app.state.session_factory() as session:
        yield SQLHealthStore(session)


HealthStorage = Annotated[PlanStore, Depends(health_store)]


# nnkienn: đọc cấu hình model chữ và ảnh của API ngoài cho các luồng cần kiểm đồng ý
def ai_backup(request: Request, store: HealthStorage) -> AIBackup | None:
    state = request.app.state
    notice = state.settings.ai_backup_notice
    if state.llm_backup is None or not notice:
        return None
    return AIBackup(
        store,
        state.llm_backup,
        state.settings.llm_backup_provider,
        notice,
        vision=getattr(state, "llm_backup_vision", None),
        protected_phrases=getattr(state, "catalog_food_names", ()),
    )


BackupAI = Annotated[AIBackup | None, Depends(ai_backup)]


# nnkienn: nối các bước hồ sơ, sàng lọc và thông tin bên kiểm soát vào kho sức khỏe
def health_profile_service(request: Request, store: HealthStorage) -> HealthProfileService:
    settings = request.app.state.settings
    controller = DataController(settings.fit_controller_name, settings.fit_contact_email)
    return HealthProfileService(store, controller)


HealthProfiles = Annotated[HealthProfileService, Depends(health_profile_service)]


# nnkienn: nối kho lộ trình và các model theo cấu hình của API
def training_plan_service(
    request: Request, store: HealthStorage, backup: BackupAI,
) -> TrainingPlanService:
    return TrainingPlanService(store, request.app.state.llm, backup)


TrainingPlans = Annotated[TrainingPlanService, Depends(training_plan_service)]


# nnkienn: nối luồng buổi tập vào kho dùng chung theo request
def today_workout_service(store: HealthStorage) -> TodayWorkoutService:
    return TodayWorkoutService(store)


TodayWorkouts = Annotated[TodayWorkoutService, Depends(today_workout_service)]


# nnkienn: dùng lộ trình hiện hành để tra hướng dẫn cho chat coach
def exercise_guidance_service(
    store: HealthStorage, plans: TrainingPlans,
) -> ExerciseGuidanceService:
    return ExerciseGuidanceService(store, plans)


ExerciseGuidance = Annotated[ExerciseGuidanceService, Depends(exercise_guidance_service)]


# nnkienn: nối kho danh mục và nhật ký admin chung một kết nối Postgres cho duyệt video
async def video_review_service(request: Request) -> AsyncIterator[VideoReviewService]:
    async with request.app.state.session_factory() as session:
        yield VideoReviewService(SQLHealthStore(session), SQLPrivacyAdminStore(session))


VideoReviews = Annotated[VideoReviewService, Depends(video_review_service)]


# nnkienn: nối kho hàng chờ yêu cầu quyền riêng tư và nhật ký admin
async def privacy_admin_service(request: Request) -> AsyncIterator[PrivacyAdminService]:
    async with request.app.state.session_factory() as session:
        yield PrivacyAdminService(SQLPrivacyAdminStore(session))


PrivacyAdmin = Annotated[PrivacyAdminService, Depends(privacy_admin_service)]


# nnkienn: tạo service và dùng một kết nối cho quyền hồ sơ cùng nhật ký
async def meal_service(request: Request, backup: BackupAI) -> AsyncIterator[MealService]:
    state = request.app.state
    async with state.session_factory() as session:
        async with session.begin():
            published = await approved_dishes(session)
        dishes = state.fixture_dishes | published
        foods = state.foods
        search = state.food_search
        export = export_catalog(dishes)
        if published:
            foods = {
                dish.id: CatalogFood(
                    dish.id, dish.portions[0].item.food, dish.aliases,
                    tuple(FoodPortion(part.unit, part.item.amount, dish.source)
                          for part in dish.portions if part.size == "medium"),
                ) for dish in published.values()
            } | foods
            indexed = getattr(state, "published_food_search", None)
            if indexed is None or indexed[0] != export.version:
                search = FoodSearch(
                    {key: (food.label.name, *food.aliases) for key, food in foods.items()},
                    search.embedder, external_embedder=search.external_embedder,
                )
                state.published_food_search = (export.version, search)
                state.catalog_food_names = tuple(dict.fromkeys(
                    cleaned
                    for food in foods.values()
                    for raw in (food.label.name, *food.aliases)
                    if len((cleaned := " ".join(raw.split())).split()) >= 2
                ))
            else:
                search = indexed[1]
        yield MealService(
            SQLMealStore(session), SQLHealthStore(session), state.food_catalog,
            state.auth_limiter.limit_food_lookup, foods,
            search, state.auth_limiter.limit_food_search, dishes=dishes,
            tracking=SQLTrackingStore(session), exercise_met=state.exercise_met,
            dish_catalog=export, photos=state.photo_cache, search_backup=backup,
            estimator=DishEstimator(SQLEstimateStore(session), search,
                                    state.settings.food_embedding_model),
            audit=SQLPrivacyAdminStore(session),
        )


Meals = Annotated[MealService, Depends(meal_service)]


# nnkienn: sở thích và nhật ký kiểm cùng hồ sơ và cùng danh mục món
def user_memory_service(meals: Meals) -> UserMemoryService:
    return UserMemoryService(meals.health, meals.dishes)


UserMemory = Annotated[UserMemoryService, Depends(user_memory_service)]


# nnkienn: nối quyền hồ sơ và nhật ký vào một kết nối Postgres
async def tracking_service(
    request: Request, backup: BackupAI,
) -> AsyncIterator[TrackingService]:
    state = request.app.state
    async with state.session_factory() as session:
        yield TrackingService(
            SQLTrackingStore(session), SQLHealthStore(session), state.llm, backup,
            state.exercise_met,
        )


Tracking = Annotated[TrackingService, Depends(tracking_service)]


# nnkienn: dùng cùng cấu hình dự phòng với luồng gợi ý sức khỏe
def ai_preferences_service(backup: BackupAI) -> AIPreferences:
    return AIPreferences(backup)


Preferences = Annotated[AIPreferences, Depends(ai_preferences_service)]


# nnkienn: nạp kho đăng ký và khóa VAPID công khai cho use case thông báo
async def push_service(request: Request) -> AsyncIterator[PushService]:
    state = request.app.state
    async with state.session_factory() as session:
        key = state.vapid_key
        yield PushService(SQLPushStore(session), public_push_key(key) if key else None,
                          SQLHealthStore(session))


Push = Annotated[PushService, Depends(push_service)]
