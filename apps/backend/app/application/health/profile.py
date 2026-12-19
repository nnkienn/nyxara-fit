from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import replace
from datetime import UTC, date, datetime, timedelta
from math import ceil
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from app.application.auth.authorization import authorize, needs_health_verification
from app.domain.auth.accounts import Actor, UIMode
from app.domain.errors import HealthConflict, InvalidProfile, InvalidTrackingDate, UnsafeGoal
from app.domain.health.profile import (
    DataController,
    HealthProfile,
    HealthStatus,
    OnboardingStage,
    PlanStatus,
    Screening,
    ScreeningAnswers,
    StartingGoal,
    StartingGoalSelection,
    body_profile,
)
from app.domain.health.safety import URGENT_ADVICE, evaluate_screening, has_urgent_signal
from app.domain.nutrition.targets import (
    BodyProfile,
    Targets,
    basal_metabolic_rate,
    calc_targets,
    calorie_floor,
    with_calories,
)
from app.domain.ports.health import HealthStore

# nnkienn: cập nhật phiên bản đồng ý khi bổ sung tính nhạy cảm, bên kiểm soát và quyền chủ thể
HEALTH_CONSENT_VERSION = "2026-12-19"


# nnkienn: xác thực ngày địa phương cho các nhật ký sức khỏe
def tracking_day(day: date | None, today: date) -> date:
    if day is not None and day > today:
        raise InvalidTrackingDate("Ngày đã chọn không thể ở trong tương lai.")
    return day if day is not None else today


# nnkienn: xác nhận quyền xử lý dữ liệu ở phiên bản hiện hành
async def require_consent(store: HealthStore, profile_id: UUID) -> None:
    if await store.consent_version(profile_id) != HEALTH_CONSENT_VERSION:
        raise HealthConflict("Bạn cần đồng ý xử lý dữ liệu sức khỏe trước khi tiếp tục.")


# nnkienn: kiểm điều kiện đọc dữ liệu sức khỏe cho các luồng tính toán
async def require_health(store: HealthStore, profile_id: UUID) -> tuple[HealthProfile, UUID]:
    await require_consent(store, profile_id)
    record = await store.health_profile(profile_id)
    if record is None:
        raise HealthConflict("Bạn cần hoàn tất hồ sơ sức khỏe trước khi tiếp tục.")
    return record


# nnkienn: khoá ngắn khi ghi ảnh đã xử lý, tránh ghi lại sau lúc rút đồng ý
@asynccontextmanager
async def photo_write(store: HealthStore, profile_id: UUID) -> AsyncIterator[None]:
    async with store.transaction():
        await store.lock_profile(profile_id)
        await require_health(store, profile_id)
        yield


# nnkienn: dùng đúng lần cân gần nhất đến ngày xem cho cả mục tiêu và tiêu hao
async def effective_body(
    store: HealthStore, profile_id: UUID, profile: HealthProfile, today: date,
) -> BodyProfile:
    body = body_profile(profile, today)
    last_weight = await store.latest_weight(profile_id, today)
    return replace(body, weight_kg=last_weight) if last_weight is not None else body


# nnkienn: chỉ nhật ký được trả số đã ghi khi mục tiêu không còn an toàn
async def effective_nutrition(
    store: HealthStore, profile_id: UUID, profile: HealthProfile, revision: UUID, today: date,
) -> tuple[Targets | None, BodyProfile]:
    body = await effective_body(store, profile_id, profile, today)
    try:
        targets = await effective_targets(store, profile_id, body, revision, today)
    except UnsafeGoal:
        return None, body
    return targets, body


# nnkienn: giữ kiểm tra an toàn trước khi áp dụng điều chỉnh theo tuần
async def effective_targets(
    store: HealthStore, profile_id: UUID, body: BodyProfile, revision: UUID, today: date,
) -> Targets:
    targets = calc_targets(body)
    changed = await store.calorie_review(profile_id, revision, today, changed_only=True)
    if changed is None:
        return targets
    floor = ceil(calorie_floor(body, basal_metabolic_rate(body)))
    requested = changed.decision.new_calories
    return with_calories(
        replace(targets, floor_applied=requested <= floor), max(floor, requested),
    )


# nnkienn: điều phối đồng ý, hồ sơ, sàng lọc và mục tiêu sức khỏe
class HealthProfileService:
    # nnkienn: dùng kho hồ sơ và thông tin bên kiểm soát cho các bước sức khỏe
    def __init__(self, store: HealthStore, controller: DataController | None = None) -> None:
        self.store = store
        self.controller = controller or DataController("", "")

    # nnkienn: khoá hồ sơ để bản tải về không lẫn dữ liệu trước và sau khi rút đồng ý
    async def export_data(self, actor: Actor, profile_id: UUID) -> dict[str, object]:
        authorize(actor, "export_data", profile_id)
        async with self.store.transaction():
            await self.store.lock_profile(profile_id)
            return await self.store.export_data(profile_id)

    # nnkienn: trả bước tiếp theo và dữ liệu sức khỏe đã lưu theo quyền phiên
    async def status(self, actor: Actor, profile_id: UUID) -> HealthStatus:
        authorize(actor, "read", profile_id)
        async with self.store.transaction():
            health = await self.store.health_profile(profile_id)
            screening = await self.store.latest_screening(profile_id)
            stage: OnboardingStage = "ready"
            if needs_health_verification(actor):
                stage = "verify_email"
            elif await self.store.consent_version(profile_id) != HEALTH_CONSENT_VERSION:
                stage = "consent"
            elif health is None:
                stage = "profile"
            plan_status: PlanStatus = "ready"
            if screening is None:
                plan_status = "needs_screening"
            elif screening.result == "stop":
                plan_status = "stopped"
            profile = health[0] if health else None
            goal = await self.store.starting_goal(profile_id) if stage == "ready" else None
            has_plan = False
            if stage == "ready" and health is not None and screening is not None and (
                screening.result != "stop"
            ):
                today = datetime.now(ZoneInfo(health[0].timezone)).date()
                week = today - timedelta(days=today.weekday())
                has_plan = (
                    await self.store.plan(profile_id, week, health[1], screening) is not None
                )
            return HealthStatus(
                stage, plan_status, HEALTH_CONSENT_VERSION, profile, screening,
                self._recommended_ui_mode(profile) if profile else None,
                starting_goal=None if goal == "pending" else goal,
                choose_starting_goal=goal == "pending",
                has_active_plan=has_plan,
                data_controller=self.controller,
            )

    # nnkienn: chỉ lưu lựa chọn sau khi hồ sơ đã sẵn sàng
    async def save_starting_goal(
        self, actor: Actor, profile_id: UUID, goal: StartingGoal,
    ) -> StartingGoalSelection:
        authorize(actor, "write_health_profile", profile_id)
        async with self.store.transaction():
            await self.store.lock_profile(profile_id)
            await require_health(self.store, profile_id)
            await self.store.save_starting_goal(profile_id, goal, datetime.now(UTC))
        return StartingGoalSelection(goal, "meal_entry" if goal == "meal" else "training_setup")

    # nnkienn: gợi ý từ mức quen dùng điện thoại, dùng tuổi khi người dùng bỏ qua câu hỏi
    @staticmethod
    def _recommended_ui_mode(profile: HealthProfile) -> UIMode:
        if profile.tech_comfort is not None:
            return "simple" if profile.tech_comfort == "limited" else "standard"
        today = datetime.now(ZoneInfo(profile.timezone)).date()
        return "simple" if body_profile(profile, today).age >= 55 else "standard"

    # nnkienn: lưu phiên bản và thời điểm đồng ý trước khi ghi dữ liệu sức khỏe
    async def accept_consent(self, actor: Actor, profile_id: UUID, version: str) -> None:
        authorize(actor, "write_health_consent", profile_id)
        if version != HEALTH_CONSENT_VERSION:
            raise HealthConflict(
                "Phiên bản đồng ý đã thay đổi. Vui lòng đọc lại trước khi tiếp tục."
            )
        async with self.store.transaction():
            await self.store.lock_profile(profile_id)
            await self.store.save_consent(profile_id, version, datetime.now(UTC))

    # nnkienn: chỉ lưu hồ sơ hợp lệ, đủ tuổi và đã đồng ý
    async def save_profile(self, actor: Actor, profile_id: UUID, health: HealthProfile) -> None:
        authorize(actor, "write_health_profile", profile_id)
        try:
            today = datetime.now(ZoneInfo(health.timezone)).date()
        except (ZoneInfoNotFoundError, ValueError) as error:
            raise InvalidProfile("Múi giờ không hợp lệ.") from error
        if body_profile(health, today).age < 18:
            raise InvalidProfile("Nyxara Fit dành cho người từ 18 tuổi.")
        if health.setting == "other" and not health.setting_note:
            raise InvalidProfile("Hãy mô tả nơi bạn thường tập.")
        if any(has_urgent_signal(note) for note in (health.goal_note, health.setting_note) if note):
            raise InvalidProfile(URGENT_ADVICE)
        async with self.store.transaction():
            await self.store.lock_profile(profile_id)
            await require_consent(self.store, profile_id)
            previous = await self.store.health_profile(profile_id)
            if previous and previous[0] == health:
                return
            if previous and replace(previous[0], preferred_time=health.preferred_time) == health:
                value = health.preferred_time
                await self.store.save_reminder_time(
                    profile_id, value.isoformat() if value else None,
                )
            else:
                await self.store.save_health_profile(profile_id, health)

    # nnkienn: thay kết quả hiện hành bằng lần sàng lọc mới nhất
    async def screen(self, actor: Actor, profile_id: UUID, answers: ScreeningAnswers) -> Screening:
        authorize(actor, "write_screening", profile_id)
        async with self.store.transaction():
            await self.store.lock_profile(profile_id)
            await require_health(self.store, profile_id)
            result, advice = evaluate_screening(answers)
            outcome = Screening(uuid4(), result, advice, datetime.now(UTC))
            await self.store.save_screening(profile_id, outcome, answers)
            return outcome

    # nnkienn: tính mục tiêu từ hồ sơ đã lưu và ngày địa phương
    async def targets(self, actor: Actor, profile_id: UUID) -> Targets:
        authorize(actor, "read", profile_id)
        async with self.store.transaction():
            health, revision = await require_health(self.store, profile_id)
            today = datetime.now(ZoneInfo(health.timezone)).date()
            body = await effective_body(self.store, profile_id, health, today)
            return await effective_targets(self.store, profile_id, body, revision, today)
