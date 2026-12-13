# nnkienn: tạo tài khoản demo và nhật ký tổng hợp trong cùng một giao dịch
import asyncio
import re
from datetime import UTC, datetime, time, timedelta
from uuid import uuid4
from zoneinfo import ZoneInfo

from pydantic import EmailStr, TypeAdapter, ValidationError
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.datastructures import State

from app.application.auth.accounts import AuthService
from app.application.health.profile import HEALTH_CONSENT_VERSION, HealthProfileService
from app.application.nutrition.estimates import DishEstimator
from app.application.nutrition.meals import CatalogPortion, MealService
from app.application.tracking.logs import TrackingService
from app.application.training.training_plan import TrainingPlanService
from app.config import get_settings
from app.domain.auth.accounts import AuthClient, TokenPair
from app.domain.errors import DomainError
from app.domain.health.profile import HealthProfile, ScreeningAnswers
from app.domain.nutrition.calories import WeighIn
from app.infrastructure.adapters.auth.store import SQLAuthStore
from app.infrastructure.adapters.health.store import SQLHealthStore
from app.infrastructure.adapters.meals.catalog import export_catalog
from app.infrastructure.adapters.meals.estimates import SQLEstimateStore
from app.infrastructure.adapters.meals.store import SQLMealStore
from app.infrastructure.adapters.tracking.store import SQLTrackingStore
from app.presentation.api.main import create_app, lifespan


# nnkienn: giữ mã xác minh trong bộ nhớ của tiến trình seed
class DemoInbox:
    code: str | None = None

    # nnkienn: nhận mã từ luồng đăng ký nội bộ mà không phát thư qua mạng
    async def send(self, to: str, subject: str, body: str) -> None:
        code = re.search(r"\b[0-9]{6}\b", body)
        if code is not None:
            self.code = code.group()


# nnkienn: dùng service thật qua các savepoint của giao dịch tạo tài khoản
async def seed_demo_account(state: State, db: AsyncSession, email: str, password: str) -> bool:
    auth_store = SQLAuthStore(db)
    async with auth_store.transaction():
        if await auth_store.account_by_email(email) is not None:
            return False

    inbox = DemoInbox()
    auth = AuthService(
        auth_store, state.passwords, state.tokens, state.auth_limiter, inbox,
        str(state.settings.auth_public_web_url), state.totp,
        AuthClient("127.0.0.1", None, "Seed demo", uuid4()), state.oauth, state.passkeys,
    )
    registration = await auth.register(email, password)
    if inbox.code is None:
        raise DomainError("Không nhận được mã xác minh demo. Hãy kiểm tra giới hạn gửi mã.")
    await auth.verify_email(registration, inbox.code)
    session = await auth.login(email, password)
    if not isinstance(session, TokenPair) or session.mfa_enrollment_required:
        raise DomainError("Tài khoản demo cần đăng nhập bằng mật khẩu.")
    actor = await auth.authenticate(session.access_token)
    profile_id = actor.profile_id

    health_store = SQLHealthStore(db)
    health = HealthProfileService(health_store)
    timezone = "Asia/Ho_Chi_Minh"
    today = datetime.now(UTC).astimezone(ZoneInfo(timezone)).date()
    profile = HealthProfile(
        sex="male", birth_date=today.replace(year=today.year - 28, day=1),
        height_cm=170, weight_kg=78,
        activity_level="light", goal="lose_fat", setting="gym",
        equipment=frozenset({"wall", "dumbbell", "barbell", "bench"}),
        painful_joints=frozenset({"knee"}), level=1, sessions_per_week=3,
        preferred_time=time(7), timezone=timezone, tech_comfort="comfortable",
        goal_note="Giảm 8 kg và tập phù hợp với đầu gối.",
    )
    await health.accept_consent(actor, profile_id, HEALTH_CONSENT_VERSION)
    await health.save_profile(actor, profile_id, profile)
    await health.screen(actor, profile_id, ScreeningAnswers(
        False, False, False, False, False, False, False, False, False,
    ))
    await TrainingPlanService(health_store).create_plan(actor, profile_id)

    meals = MealService(
        SQLMealStore(db), health_store, state.food_catalog, state.auth_limiter.limit_food_lookup,
        state.foods, state.food_search, state.auth_limiter.limit_food_search,
        dishes=state.fixture_dishes, tracking=SQLTrackingStore(db),
        exercise_met=state.exercise_met, dish_catalog=export_catalog(state.fixture_dishes),
        photos=state.photo_cache,
        estimator=DishEstimator(SQLEstimateStore(db), state.food_search,
                                state.settings.food_embedding_model),
    )
    for days_ago, portions in (
        (2, [CatalogPortion("pho-thit", 350)]),
        (1, [CatalogPortion("com-trang", 150), CatalogPortion("uc-ga-nuong", 120)]),
        (0, [CatalogPortion("trung-luoc", 100), CatalogPortion("chuoi", 110)]),
    ):
        meal = await meals.draft(actor, portions, today - timedelta(days=days_ago))
        await meals.confirm(actor, meal.id)

    tracking = TrackingService(SQLTrackingStore(db), health_store)
    weights = (78.2, 78.1, 78.2, 78.0, 78.1, 78.0, 77.9, 78.0, 77.9, 77.8, 77.9, 77.8, 77.8, 77.7)
    for days_ago, kg in zip(range(13, -1, -1), weights, strict=True):
        await tracking.save_weight(actor, WeighIn(today - timedelta(days=days_ago), kg), None)
    await auth.revoke_session(actor, actor.session_id)
    return True


# nnkienn: xác thực secret và giữ nguyên tài khoản có sẵn khi đăng ký đồng thời
async def main() -> None:
    settings = get_settings()
    raw_email = settings.demo_account_email.get_secret_value()
    password = settings.demo_account_password.get_secret_value()
    if not raw_email.strip() or not password:
        raise SystemExit("Cần cấu hình DEMO_ACCOUNT_EMAIL và DEMO_ACCOUNT_PASSWORD.")
    try:
        email = TypeAdapter(EmailStr).validate_python(raw_email).casefold()
    except ValidationError:
        raise SystemExit("DEMO_ACCOUNT_EMAIL không hợp lệ.") from None
    if len(password) > 128:
        raise SystemExit("DEMO_ACCOUNT_PASSWORD chỉ được dài tối đa 128 ký tự.")

    app = create_app()
    async with lifespan(app):
        engine = app.state.session_factory.kw["bind"].execution_options(
            isolation_level="REPEATABLE READ",
        )
        for attempt in range(2):
            try:
                async with engine.begin() as connection, AsyncSession(
                    connection, join_transaction_mode="create_savepoint",
                ) as db:
                    created = await seed_demo_account(app.state, db, email, password)
                break
            except DBAPIError as error:
                if getattr(error.orig, "sqlstate", None) != "40001" or attempt:
                    raise SystemExit("Không ghi được tài khoản demo vào Postgres.") from None
            except DomainError as error:
                raise SystemExit(str(error)) from None
    print("Đã tạo tài khoản demo." if created else "Tài khoản demo đã tồn tại.")


if __name__ == "__main__":
    asyncio.run(main())
