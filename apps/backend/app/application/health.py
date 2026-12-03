from datetime import UTC, date, datetime, timedelta
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from app.application.authorization import authorize, needs_health_verification
from app.domain import exercises, nutrition
from app.domain.auth import Actor
from app.domain.catalog import CatalogExercise
from app.domain.errors import (
    CalculationsUnavailable,
    HealthConflict,
    InvalidProfile,
    NotFound,
)
from app.domain.exercises import TrainingConstraints
from app.domain.health import (
    HealthProfile,
    HealthStatus,
    OnboardingStage,
    Plan,
    PlanItem,
    PlanSession,
    Screening,
    ScreeningAnswers,
)
from app.domain.nutrition import BodyProfile, Targets
from app.domain.planning import build_slots
from app.domain.ports.health import HealthStore
from app.domain.safety import evaluate_screening

HEALTH_CONSENT_VERSION = "2026-12-03"
CALCULATIONS_UNAVAILABLE = "Tính mục tiêu và lộ trình hiện chưa sẵn sàng. Vui lòng thử lại sau."
NO_EXERCISE = "Chưa có bài phù hợp cho phần này."


# nnkienn: tính tuổi tròn từ ngày sinh và ngày địa phương
def body_profile(health: HealthProfile, today: date) -> BodyProfile:
    born = health.birth_date
    age = today.year - born.year - ((today.month, today.day) < (born.month, born.day))
    return BodyProfile(
        health.sex, age, health.height_cm, health.weight_kg, health.activity_level, health.goal
    )


# nnkienn: thực thi luồng đồng ý, hồ sơ, sàng lọc và lộ trình
class HealthService:
    def __init__(self, store: HealthStore) -> None:
        self.store = store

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
            elif screening is None:
                stage = "screening"
            elif screening.result == "stop":
                stage = "stopped"
            return HealthStatus(
                stage, HEALTH_CONSENT_VERSION, health[0] if health else None, screening
            )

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
        async with self.store.transaction():
            await self.store.lock_profile(profile_id)
            await self._require_consent(profile_id)
            previous = await self.store.health_profile(profile_id)
            if previous is None or previous[0] != health:
                await self.store.save_health_profile(profile_id, health)

    # nnkienn: thay kết quả hiện hành bằng lần sàng lọc mới nhất
    async def screen(self, actor: Actor, profile_id: UUID, answers: ScreeningAnswers) -> Screening:
        authorize(actor, "write_screening", profile_id)
        async with self.store.transaction():
            await self.store.lock_profile(profile_id)
            await self._require_health(profile_id)
            result, advice = evaluate_screening(answers)
            outcome = Screening(uuid4(), result, advice, datetime.now(UTC))
            await self.store.save_screening(profile_id, outcome, answers)
            return outcome

    # nnkienn: tính mục tiêu qua đúng hàm domain người dùng tự gõ
    async def targets(self, actor: Actor, profile_id: UUID) -> Targets:
        authorize(actor, "read", profile_id)
        async with self.store.transaction():
            health, _ = await self._require_health(profile_id)
            return self._calculate(health, datetime.now(ZoneInfo(health.timezone)).date())

    # nnkienn: chỉ trả lộ trình của dữ liệu và kết quả sàng lọc hiện tại
    async def current_plan(self, actor: Actor, profile_id: UUID) -> Plan | None:
        authorize(actor, "read", profile_id)
        async with self.store.transaction():
            await self.store.lock_profile(profile_id)
            if await self.store.consent_version(profile_id) != HEALTH_CONSENT_VERSION:
                return None
            health = await self.store.health_profile(profile_id)
            screening = await self.store.latest_screening(profile_id)
            if health is None or screening is None or screening.result == "stop":
                return None
            today = datetime.now(ZoneInfo(health[0].timezone)).date()
            week = today - timedelta(days=today.weekday())
            return await self.store.plan(profile_id, week, health[1], screening)

    # nnkienn: sàng lọc trước khi tính, chọn ứng viên đầu và giữ ô không đủ điều kiện
    async def create_plan(self, actor: Actor, profile_id: UUID) -> Plan:
        authorize(actor, "create_plan", profile_id)
        async with self.store.transaction():
            await self.store.lock_profile(profile_id)
            health, revision = await self._require_health(profile_id)
            screening = await self.store.latest_screening(profile_id)
            if screening is None:
                raise HealthConflict("Bạn cần sàng lọc sức khỏe trước khi tạo lộ trình.")
            if screening.result == "stop":
                raise HealthConflict(screening.advice)
            today = datetime.now(ZoneInfo(health.timezone)).date()
            week = today - timedelta(days=today.weekday())
            existing = await self.store.plan(profile_id, week, revision, screening)
            if existing is not None:
                return existing
            self._calculate(health, today)
            catalog = await self.store.catalog()
            if not catalog:
                raise HealthConflict("Kho bài tập chưa có dữ liệu.")
            constraints = TrainingConstraints(
                health.setting,
                health.equipment,
                health.level,
                health.painful_joints,
                screening.result,
            )
            library = [entry.exercise for entry in catalog]
            slots = build_slots(health.sessions_per_week, health.level, screening.result)
            sessions = []
            for index, template in enumerate(slots):
                try:
                    selected = exercises.select_exercises(library, constraints, template)
                except NotImplementedError as error:
                    raise CalculationsUnavailable(CALCULATIONS_UNAVAILABLE) from error
                items = tuple(
                    PlanItem(
                        slot.slot.pattern,
                        slot.candidates[0].id if slot.candidates else None,
                        slot.candidates[0].name_vi if slot.candidates else None,
                        (
                            "Bài nhẹ phù hợp với kết quả sàng lọc và dụng cụ bạn có."
                            if screening.result == "caution"
                            else "Bài phù hợp với nơi tập, dụng cụ và mức tập bạn đã chọn."
                        )
                        if slot.candidates
                        else NO_EXERCISE,
                    )
                    for slot in selected
                )
                day = week + timedelta(days=index * 7 // len(slots))
                sessions.append(PlanSession(day, items))
            plan = Plan(uuid4(), week, tuple(sessions), screening.result)
            await self.store.save_plan(profile_id, revision, screening.id, plan)
            return plan

    # nnkienn: lấy chi tiết bài từ cùng kho dùng để lên lộ trình
    async def exercise(self, actor: Actor, exercise_id: str) -> CatalogExercise:
        authorize(actor, "read", actor.profile_id)
        async with self.store.transaction():
            entry = await self.store.exercise(exercise_id)
            if entry is None:
                raise NotFound("Không tìm thấy bài tập.")
            return entry

    # nnkienn: xác nhận quyền xử lý dữ liệu ở phiên bản hiện hành
    async def _require_consent(self, profile_id: UUID) -> None:
        if await self.store.consent_version(profile_id) != HEALTH_CONSENT_VERSION:
            raise HealthConflict("Bạn cần đồng ý xử lý dữ liệu sức khỏe trước khi tiếp tục.")

    # nnkienn: kiểm điều kiện đọc dữ liệu sức khỏe cho các luồng tính toán
    async def _require_health(self, profile_id: UUID) -> tuple[HealthProfile, UUID]:
        await self._require_consent(profile_id)
        record = await self.store.health_profile(profile_id)
        if record is None:
            raise HealthConflict("Bạn cần hoàn tất hồ sơ sức khỏe trước khi tiếp tục.")
        return record

    # nnkienn: chuyển trạng thái stub U1 thành lỗi API rõ ràng
    @staticmethod
    def _calculate(health: HealthProfile, today: date) -> Targets:
        try:
            return nutrition.calc_targets(body_profile(health, today))
        except NotImplementedError as error:
            raise CalculationsUnavailable(CALCULATIONS_UNAVAILABLE) from error
