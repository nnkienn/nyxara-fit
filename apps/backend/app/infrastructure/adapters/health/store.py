from dataclasses import asdict
from datetime import date, datetime, timedelta
from uuid import UUID, uuid4

from pydantic import TypeAdapter
from sqlalchemy import Select, case, delete, func, literal, or_, select, true, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.errors import NotFound
from app.domain.health.memory import MemoryKind
from app.domain.health.profile import (
    HealthProfile,
    Plan,
    PlanItem,
    PlanSession,
    Screening,
    ScreeningAnswers,
    StartingGoal,
    StoredStartingGoal,
)
from app.domain.nutrition.calories import CalorieAdjustment, CalorieReview
from app.domain.training.catalog import CatalogExercise
from app.domain.training.progression import INITIAL_HOLD, Prescription
from app.domain.training.workout import Phase, Workout
from app.infrastructure.adapters.auth.models import (
    auth_events,
    auth_identities,
    auth_passkeys,
    auth_sessions,
    household_members,
    households,
    profiles,
    referrals,
    users,
)
from app.infrastructure.adapters.exercises.catalog import query_catalog
from app.infrastructure.adapters.exercises.models import exercise_guides, exercises
from app.infrastructure.adapters.health.models import (
    calorie_adjustments,
    consent_events,
    health_consents,
    health_profiles,
    notification_preferences,
    plan_items,
    plan_sessions,
    plans,
    push_subscriptions,
    screenings,
    third_party_ai_consents,
    user_memory,
    workout_logs,
)
from app.infrastructure.adapters.llm.models import ai_calls, ai_photo_corrections, ai_questions
from app.infrastructure.adapters.meals.models import (
    dish_candidate_votes,
    meal_favorites,
    meal_logs,
    meal_portions,
    meal_rescue_preferences,
    personal_recipe_items,
    personal_recipes,
)
from app.infrastructure.adapters.tracking.models import (
    active_days,
    activity_logs,
    habit_waterings,
    product_events,
    water_logs,
    weigh_ins,
)

health_schema = TypeAdapter(HealthProfile)
workout_schema = TypeAdapter(Workout)
prescription_schema = TypeAdapter(Prescription)


# nnkienn: ghi bằng chứng rút đồng ý đang có trước khi CASCADE xoá hồ sơ
async def record_withdrawals(db: AsyncSession, profile_ids: Select, now: datetime) -> None:
    columns = ["id", "profile_id", "kind", "action", "version", "occurred_at"]
    withdrawn = literal("withdrawn")
    for kind, table, version, held in (
        ("health", health_consents, health_consents.c.version, true()),
        ("third_party_ai", third_party_ai_consents, third_party_ai_consents.c.notice,
         third_party_ai_consents.c.allowed),
    ):
        rows = select(
            func.gen_random_uuid(), table.c.profile_id, literal(kind), withdrawn, version,
            literal(now),
        ).where(table.c.profile_id.in_(profile_ids), held)
        await db.execute(insert(consent_events).from_select(columns, rows))


# nnkienn: một dòng plan_items cho cả lúc tạo lộ trình và lúc sửa buổi
def _item_row(session_id: UUID, item: PlanItem) -> dict[str, object]:
    return {
        "session_id": session_id,
        "position": item.position,
        "exercise_id": item.exercise_id,
        "pattern": item.pattern,
        "explanation": item.explanation,
        "prescription": asdict(item.prescription) if item.prescription else None,
        "load_reason": item.load_reason,
    }


# nnkienn: đọc ghi hồ sơ sức khỏe và lộ trình qua Postgres
class SQLHealthStore:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    # nnkienn: giữ ghi hồ sơ và kế hoạch trong cùng phạm vi giao dịch
    def transaction(self):
        return self.db.begin()

    # nnkienn: tuần tự hóa đổi hồ sơ, sàng lọc và tạo lộ trình của cùng người
    async def lock_profile(self, profile_id: UUID) -> None:
        key = await self.db.scalar(
            select(profiles.c.id).where(profiles.c.id == profile_id).with_for_update()
        )
        if key is None:
            raise NotFound("Không tìm thấy hồ sơ.")

    # nnkienn: xuất các bảng cá nhân, lọc bảng con theo khoá ngoại của bữa và lộ trình
    async def export_data(self, profile_id: UUID) -> dict[str, object]:
        profile = (await self.db.execute(
            select(profiles.c.id, profiles.c.display_name, profiles.c.ui_mode)
            .where(profiles.c.id == profile_id)
        )).mappings().one()
        data: dict[str, object] = {"profile": dict(profile)}
        meals = select(meal_logs.c.id).where(meal_logs.c.profile_id == profile_id)
        recipes = select(personal_recipes.c.id).where(personal_recipes.c.profile_id == profile_id)
        owned = select(plans.c.id).where(plans.c.profile_id == profile_id)
        sessions = select(plan_sessions.c.id).where(plan_sessions.c.plan_id.in_(owned))
        queries = {
            table.name: select(table).where(table.c.profile_id == profile_id)
            for table in (
                active_days, product_events, personal_recipes, ai_calls, user_memory,
                health_profiles, health_consents, third_party_ai_consents, consent_events,
                screenings,
                calorie_adjustments, meal_logs, meal_portions, meal_rescue_preferences,
                dish_candidate_votes, water_logs, weigh_ins, habit_waterings, plans, activity_logs,
            )
        }
        reminders = notification_preferences.c
        user_id = select(profiles.c.user_id).where(profiles.c.id == profile_id).scalar_subquery()
        account, identity, session, event, passkey = (
            users.c, auth_identities.c, auth_sessions.c, auth_events.c, auth_passkeys.c,
        )
        # nnkienn: thêm dữ liệu tài khoản, bỏ mật khẩu băm, token, khoá và dữ liệu của người khác
        queries.update(
            account=select(
                account.email, account.role, account.email_verified, account.pro_until,
                account.trial_used_at, account.rewarded_invites,
            ).where(account.id == user_id),
            auth_identities=select(identity.provider, identity.subject).where(
                identity.user_id == user_id,
            ),
            auth_sessions=select(
                session.device_name, session.created_at, session.last_seen_at,
                session.expires_at, session.revoked_at,
            ).where(session.user_id == user_id),
            auth_events=select(
                event.kind, event.created_at, event.ip_prefix, event.device_name,
            ).where(event.user_id == user_id),
            auth_passkeys=select(
                passkey.name, passkey.created_at, passkey.last_used_at,
            ).where(passkey.user_id == user_id),
            households=select(
                households.c.id, (households.c.manager_user_id == user_id).label("is_manager"),
            ).where(or_(
                households.c.manager_user_id == user_id,
                households.c.id.in_(select(household_members.c.household_id).where(
                    household_members.c.user_id == user_id,
                )),
            )),
            referrals=select(
                (referrals.c.inviter_id == user_id).label("is_inviter"), referrals.c.rewarded_at,
            ).where(or_(referrals.c.inviter_id == user_id, referrals.c.invitee_id == user_id)),
            push_subscriptions=select(
                push_subscriptions.c.id, push_subscriptions.c.last_sent_day,
            ).where(push_subscriptions.c.profile_id == profile_id),
            notification_preferences=select(
                reminders.options, reminders.paused_until, reminders.last_day,
                reminders.last_checkin_day, reminders.story_day, reminders.story_key,
            ).where(reminders.profile_id == profile_id),
            ai_questions=select(ai_questions).where(ai_questions.c.call_id.in_(
                select(ai_calls.c.id).where(ai_calls.c.profile_id == profile_id),
            )),
            ai_photo_corrections=select(ai_photo_corrections).where(
                ai_photo_corrections.c.meal_id.in_(meals),
            ),
            personal_recipe_items=select(personal_recipe_items).where(
                personal_recipe_items.c.recipe_id.in_(recipes),
            ),
            meal_favorites=select(meal_favorites).where(meal_favorites.c.meal_id.in_(meals)),
            plan_sessions=select(plan_sessions).where(plan_sessions.c.plan_id.in_(owned)),
            plan_items=select(plan_items).where(plan_items.c.session_id.in_(sessions)),
            workout_logs=select(workout_logs).where(workout_logs.c.plan_id.in_(owned)),
        )
        for name, query in queries.items():
            data[name] = [dict(row) for row in (await self.db.execute(query)).mappings()]
        return data

    # nnkienn: nhiều thiết bị cùng mở Hôm nay chỉ tạo một dòng
    async def mark_active(self, profile_id: UUID, day: date) -> None:
        await self.db.execute(
            insert(active_days).values(profile_id=profile_id, day=day).on_conflict_do_nothing()
        )

    # nnkienn: đọc phiên bản đồng ý đã được lưu
    async def consent_version(self, profile_id: UUID) -> str | None:
        return await self.db.scalar(
            select(health_consents.c.version).where(health_consents.c.profile_id == profile_id)
        )

    # nnkienn: giữ thời điểm đồng ý lần đầu cho từng phiên bản hiện hành
    async def save_consent(self, profile_id: UUID, version: str, now: datetime) -> None:
        statement = insert(health_consents).values(
            profile_id=profile_id, version=version, accepted_at=now
        )
        await self.db.execute(
            statement.on_conflict_do_update(
                index_elements=[health_consents.c.profile_id],
                set_={"version": version, "accepted_at": now},
                where=health_consents.c.version != version,
            )
        )
        await self.db.execute(insert(consent_events).values(
            id=uuid4(), profile_id=profile_id, kind="health", action="granted",
            version=version, occurred_at=now,
        ))

    # nnkienn: chỉ đọc lựa chọn cho đúng nhà cung cấp và phiên bản thông báo
    async def ai_consent(self, profile_id: UUID, notice: str) -> bool | None:
        table = third_party_ai_consents
        return await self.db.scalar(select(table.c.allowed).where(
            table.c.profile_id == profile_id, table.c.notice == notice,
        ))

    # nnkienn: lấy tên hồ sơ hiện tại và người nhà để lọc định danh trước khi gửi API ngoài
    async def household_names(self, profile_id: UUID) -> tuple[str, ...]:
        owner = select(profiles.c.user_id).where(profiles.c.id == profile_id).scalar_subquery()
        related_households = select(households.c.id).where(
            or_(
                households.c.manager_user_id == owner,
                households.c.id.in_(
                    select(household_members.c.household_id).where(
                        household_members.c.user_id == owner,
                    )
                ),
            )
        )
        member_users = select(household_members.c.user_id).where(
            household_members.c.household_id.in_(related_households),
        )
        manager_users = select(households.c.manager_user_id).where(
            households.c.id.in_(related_households),
        )
        rows = await self.db.scalars(
            select(profiles.c.display_name).where(
                profiles.c.display_name.is_not(None),
                or_(
                    profiles.c.id == profile_id,
                    profiles.c.user_id.in_(member_users),
                    profiles.c.user_id.in_(manager_users),
                ),
            )
        )
        return tuple(dict.fromkeys(name.strip() for name in rows if name and name.strip()))

    # nnkienn: kiểm đồng ý và đọc tên gia đình trong một giao dịch đọc của phiên hiện hành
    async def ai_consent_names(self, profile_id: UUID, notice: str) -> tuple[str, ...] | None:
        async with self.db.begin():
            allowed = await self.ai_consent(profile_id, notice)
            if allowed is not True:
                return None
            return await self.household_names(profile_id)

    # nnkienn: lưu cả đồng ý và thu hồi trong phạm vi hồ sơ chính chủ
    async def save_ai_consent(
        self, profile_id: UUID, notice: str, allowed: bool, now: datetime,
    ) -> None:
        table = third_party_ai_consents
        values = {"notice": notice, "allowed": allowed, "updated_at": now}
        statement = insert(table).values(profile_id=profile_id, **values)
        await self.db.execute(statement.on_conflict_do_update(
            index_elements=[table.c.profile_id], set_=values,
        ))
        await self.db.execute(insert(consent_events).values(
            id=uuid4(), profile_id=profile_id, kind="third_party_ai",
            action="granted" if allowed else "declined", version=notice, occurred_at=now,
        ))

    # nnkienn: lấy các lựa chọn đã xác nhận của chính hồ sơ
    async def user_memory(self, profile_id: UUID) -> dict[MemoryKind, str]:
        rows = await self.db.execute(select(user_memory.c.kind, user_memory.c.value).where(
            user_memory.c.profile_id == profile_id,
        ))
        return {kind: value for kind, value in rows}

    # nnkienn: ghi lặp cùng giá trị không sinh dòng mới hay đổi thời điểm xác nhận
    async def save_user_memory(
        self, profile_id: UUID, kind: MemoryKind, value: str | None, now: datetime,
    ) -> None:
        if value is None:
            await self.db.execute(delete(user_memory).where(
                user_memory.c.profile_id == profile_id, user_memory.c.kind == kind,
            ))
            return
        statement = insert(user_memory).values(
            profile_id=profile_id, kind=kind, value=value, updated_at=now,
        )
        await self.db.execute(statement.on_conflict_do_update(
            index_elements=[user_memory.c.profile_id, user_memory.c.kind],
            set_={"value": value, "updated_at": now},
            where=user_memory.c.value != value,
        ))

    # nnkienn: lấy lần xét hoặc lần đổi mức cuối cùng cho mốc ngày được yêu cầu
    async def calorie_review(
        self, profile_id: UUID, revision: UUID, through: date, *, changed_only: bool = False,
    ) -> CalorieReview | None:
        table = calorie_adjustments
        query = select(table).where(
            table.c.profile_id == profile_id, table.c.profile_revision == revision,
            table.c.day <= through,
        )
        if changed_only:
            query = query.where(table.c.action.in_(("increase", "decrease")))
        row = (await self.db.execute(query.order_by(table.c.day.desc()).limit(1))).one_or_none()
        return CalorieReview(row.day, CalorieAdjustment(
            row.action, row.new_calories, row.weekly_change_pct, row.reason,
        )) if row else None

    # nnkienn: dùng lần cân thực tế mới nhất để tính các chỉ số và sàn calo
    async def latest_weight(self, profile_id: UUID, through: date) -> float | None:
        result = await self.db.scalar(select(weigh_ins.c.weight_kg).where(
            weigh_ins.c.profile_id == profile_id, weigh_ins.c.day <= through,
        ).order_by(weigh_ins.c.day.desc()).limit(1))
        return float(result) if result is not None else None

    # nnkienn: một kết quả cho mỗi tuần đã khép dù worker chạy lại
    async def save_calorie_review(
        self, profile_id: UUID, revision: UUID, review: CalorieReview,
    ) -> None:
        table = calorie_adjustments
        statement = insert(table).values(
            profile_id=profile_id, profile_revision=revision, day=review.day,
            **asdict(review.decision),
        )
        await self.db.execute(statement.on_conflict_do_update(
            index_elements=list(table.primary_key), set_=asdict(review.decision),
            where=table.c.action == "insufficient_data",
        ))

    # nnkienn: đọc hồ sơ và định danh nội dung đang có hiệu lực
    async def health_profile(self, profile_id: UUID) -> tuple[HealthProfile, UUID] | None:
        row = (
            await self.db.execute(
                select(health_profiles.c.details, health_profiles.c.revision).where(
                    health_profiles.c.profile_id == profile_id
                )
            )
        ).one_or_none()
        return (health_schema.validate_python(row.details), row.revision) if row else None

    # nnkienn: chỉ đổi giờ, giữ nguyên phiên bản đầu vào tính lộ trình và calo
    async def save_reminder_time(self, profile_id: UUID, value: str | None) -> None:
        await self.db.execute(update(health_profiles).where(
            health_profiles.c.profile_id == profile_id,
        ).values(details=health_profiles.c.details.op("||")({"preferred_time": value})))

    # nnkienn: lưu hồ sơ với revision mới để loại lộ trình đã cũ khỏi màn hiện hành
    async def save_health_profile(self, profile_id: UUID, health: HealthProfile) -> None:
        values = {"revision": uuid4(), "details": health_schema.dump_python(health, mode="json")}
        statement = insert(health_profiles).values(profile_id=profile_id, **values)
        await self.db.execute(
            statement.on_conflict_do_update(
                index_elements=[health_profiles.c.profile_id],
                set_=values,
            )
        )

    # nnkienn: đọc lựa chọn bắt đầu mà không đổi phiên bản lộ trình
    async def starting_goal(self, profile_id: UUID) -> StoredStartingGoal | None:
        return await self.db.scalar(
            select(health_profiles.c.starting_goal)
            .where(health_profiles.c.profile_id == profile_id)
        )

    # nnkienn: giữ nguyên mốc đo khi người dùng lưu lại hoặc đổi mục tiêu
    async def save_starting_goal(self, profile_id: UUID, goal: StartingGoal, now: datetime) -> None:
        columns = health_profiles.c
        await self.db.execute(
            update(health_profiles).where(columns.profile_id == profile_id).values(
                starting_goal=goal,
                first_meal_started_at=case(
                    (columns.starting_goal == "pending", now if goal == "meal" else None),
                    else_=columns.first_meal_started_at,
                ),
            )
        )

    # nnkienn: lấy lần sàng lọc gần nhất của hồ sơ
    async def latest_screening(self, profile_id: UUID) -> Screening | None:
        row = (
            await self.db.execute(
                select(
                    screenings.c.id,
                    screenings.c.result,
                    screenings.c.advice,
                    screenings.c.created_at,
                )
                .where(screenings.c.profile_id == profile_id)
                .order_by(screenings.c.created_at.desc(), screenings.c.id.desc())
                .limit(1)
            )
        ).one_or_none()
        return Screening(*row) if row else None

    # nnkienn: lưu câu trả lời và quyết định sàng lọc ở cùng bản ghi
    async def save_screening(
        self, profile_id: UUID, screening: Screening, answers: ScreeningAnswers
    ) -> None:
        await self.db.execute(
            insert(screenings).values(
                profile_id=profile_id, answers=asdict(answers), **asdict(screening)
            )
        )

    # nnkienn: nạp kho bài cho bộ chọn theo một thứ tự ổn định
    async def catalog(self) -> list[CatalogExercise]:
        return await query_catalog(self.db)

    # nnkienn: dùng cùng kho cho chi tiết bài và sinh lộ trình
    async def exercise(self, exercise_id: str) -> CatalogExercise | None:
        entries = await query_catalog(self.db, exercise_id)
        return entries[0] if entries else None

    # nnkienn: ghi URL và quyền hiển thị của video trong cùng câu lệnh
    async def save_video_review(self, exercise_id: str, url: str | None, approved: bool) -> bool:
        result = await self.db.execute(
            update(exercise_guides)
            .where(exercise_guides.c.exercise_id == exercise_id)
            .values(video_url=url, video_verified=approved)
            .returning(exercise_guides.c.exercise_id)
        )
        return result.scalar_one_or_none() is not None

    # nnkienn: không đọc lộ trình của dữ liệu sức khỏe hay sàng lọc đã cũ
    async def plan(
        self, profile_id: UUID, week: date, revision: UUID, screening: Screening
    ) -> Plan | None:
        row = (await self.db.execute(
            select(plans.c.id, plans.c.revision).where(
                plans.c.profile_id == profile_id,
                plans.c.week_start == week,
                plans.c.profile_revision == revision,
                plans.c.screening_id == screening.id,
            )
        )).one_or_none()
        if row is None or screening.result == "stop":
            return None
        plan_id, edit_revision = row
        rows = (
            await self.db.execute(
                select(
                    plan_sessions.c.id,
                    plan_sessions.c.day,
                    plan_items.c.position,
                    plan_items.c.pattern,
                    plan_items.c.exercise_id,
                    exercises.c.name_vi,
                    exercises.c.name_en,
                    exercises.c.timed,
                    plan_items.c.explanation,
                    plan_items.c.prescription,
                    plan_items.c.load_reason,
                )
                .select_from(plan_sessions.outerjoin(plan_items).outerjoin(exercises))
                .where(plan_sessions.c.plan_id == plan_id)
                .order_by(plan_sessions.c.day, plan_items.c.position)
            )
        ).all()
        sessions: dict[tuple[UUID, date], list[PlanItem]] = {}
        for row in rows:
            items = sessions.setdefault((row.id, row.day), [])
            if row.position is not None:
                dose = prescription_schema.validate_python(row.prescription) \
                    if row.prescription else None
                # Lộ trình tạo trước khi có đồng hồ vẫn dùng đơn vị hiện tại của kho.
                if row.timed and not (dose and dose.hold_seconds):
                    dose = INITIAL_HOLD
                items.append(PlanItem(
                    row.pattern, row.exercise_id, row.name_vi, row.explanation, row.position,
                    dose, row.load_reason, name_en=row.name_en,
                ))
        return Plan(
            plan_id,
            week,
            tuple(PlanSession(day, tuple(items), session_id)
                  for (session_id, day), items in sessions.items()),
            screening.result,
            revision=edit_revision,
        )

    # nnkienn: ghi toàn bộ buổi và ô tập dưới một lộ trình
    async def save_plan(
        self, profile_id: UUID, revision: UUID, screening_id: UUID, plan: Plan
    ) -> None:
        await self.db.execute(
            insert(plans).values(
                id=plan.id,
                profile_id=profile_id,
                profile_revision=revision,
                screening_id=screening_id,
                week_start=plan.week_start,
            )
        )
        await self.db.execute(
            insert(plan_sessions),
            [
                {"id": session.id, "plan_id": plan.id, "day": session.day}
                for session in plan.sessions
            ],
        )
        items = [_item_row(session.id, item) for session in plan.sessions for item in session.items]
        if items:
            await self.db.execute(insert(plan_items), items)

    # nnkienn: giữ cả ngày có tiến độ ở lộ trình trước cùng hồ sơ khi xét dời buổi
    async def workout_days(
        self, profile_id: UUID, start: date, end: date,
    ) -> dict[date, set[Phase]]:
        rows = await self.db.execute(
            select(workout_logs.c.day, workout_logs.c.details)
            .join(plans, workout_logs.c.plan_id == plans.c.id)
            .where(plans.c.profile_id == profile_id, workout_logs.c.day.between(start, end))
        )
        days: dict[date, set[Phase]] = {}
        for day, details in rows:
            days.setdefault(day, set()).add(workout_schema.validate_python(details).phase())
        return days

    # nnkienn: lưu ngày chọn nghỉ và chỉ xóa đúng bản ghi nghỉ khi hoàn tác
    async def set_session_rest(
        self, plan_id: UUID, day: date, skipped_on: date | None, now: datetime,
    ) -> None:
        if skipped_on is not None:
            await self.save_workout(plan_id, day, Workout((), skipped_on=skipped_on), now)
        else:
            await self._clear_rest(plan_id, day)
        await self._bump_plan_revision(plan_id)

    # nnkienn: không đụng tới nhật ký tập khi bỏ trạng thái nghỉ
    async def _clear_rest(self, plan_id: UUID, day: date) -> None:
        await self.db.execute(delete(workout_logs).where(
            workout_logs.c.plan_id == plan_id, workout_logs.c.day == day,
            workout_logs.c.details["skipped_on"].as_string().is_not(None),
        ))

    # nnkienn: đổi ngày trong một giao dịch, giữ mã và bài tập của cả hai buổi
    async def reschedule(
        self, plan_id: UUID, session: PlanSession, new_day: date, swap_id: UUID | None,
    ) -> None:
        move = update(plan_sessions).where(plan_sessions.c.plan_id == plan_id)
        if swap_id:
            await self._clear_rest(plan_id, new_day)
            # UNIQUE theo ngày trong tuần, tạm đưa buổi nghỉ ra ngoài tuần đến khi đổi xong.
            await self.db.execute(move.where(plan_sessions.c.id == swap_id).values(
                day=new_day + timedelta(weeks=1),
            ))
        await self.db.execute(move.where(plan_sessions.c.id == session.id).values(day=new_day))
        if swap_id:
            await self.db.execute(move.where(plan_sessions.c.id == swap_id).values(day=session.day))
        await self._bump_plan_revision(plan_id)

    # nnkienn: ghi lại toàn bộ bài của một buổi và tăng phiên bản để từ chối yêu cầu cũ
    async def save_session_items(
        self, plan_id: UUID, session_id: UUID, items: tuple[PlanItem, ...],
    ) -> None:
        await self.db.execute(delete(plan_items).where(plan_items.c.session_id == session_id))
        await self.db.execute(insert(plan_items), [_item_row(session_id, item) for item in items])
        await self._bump_plan_revision(plan_id)

    # nnkienn: tăng phiên bản kế hoạch trong cùng giao dịch cập nhật buổi hoặc bài tập
    async def _bump_plan_revision(self, plan_id: UUID) -> None:
        await self.db.execute(update(plans).where(plans.c.id == plan_id)
                              .values(revision=plans.c.revision + 1))

    # nnkienn: khôi phục buổi tập từ bản ghi Postgres của đúng ngày
    async def workout(self, plan_id: UUID, day: date) -> Workout | None:
        details = await self.db.scalar(
            select(workout_logs.c.details)
            .where(workout_logs.c.plan_id == plan_id, workout_logs.c.day == day)
        )
        return workout_schema.validate_python(details) if details else None

    # nnkienn: không báo mở lại nhiệm vụ nếu vận động tự do đã đủ trước buổi tập
    async def activity_minutes_before(
        self, profile_id: UUID, day: date, before: datetime,
    ) -> int:
        c = activity_logs.c
        return await self.db.scalar(select(func.sum(c.minutes)).where(
            c.profile_id == profile_id, c.day == day, c.created_at <= before,
        )) or 0

    # nnkienn: lấy cả buổi kết thúc sớm không đánh giá mức mệt, theo thứ tự cũ tới mới
    async def training_workouts(
        self, profile_id: UUID, before: date, exercise_id: str | None = None,
    ) -> list[tuple[date, Workout]]:
        logs = workout_logs.c
        query = select(logs.day, logs.details).join(plans, logs.plan_id == plans.c.id).where(
            plans.c.profile_id == profile_id, logs.day < before,
            logs.details["finished_at"].as_string().is_not(None),
        )
        if exercise_id is not None:
            match = [{"exercise_id": exercise_id}]
            query = query.where(
                logs.details.contains({"items": match})
                | logs.details.contains({"past_exercises": match})
            )
        rows = await self.db.execute(query.order_by(logs.day, logs.updated_at))
        return [
            (day, workout) for day, details in rows
            if (workout := workout_schema.validate_python(details)).phase() == "complete"
        ]

    # nnkienn: ghi nguyên tử tiến độ, hiệp, kết quả và báo đau trong một bản ghi
    async def save_workout(
        self, plan_id: UUID, day: date, workout: Workout, now: datetime
    ) -> None:
        # Hai trường chỉ dành cho phản hồi, không lưu bản sao lịch sử vào từng bài.
        display = {"__all__": {"previous_sets", "needs_initial_load"}}
        details = workout_schema.dump_python(
            workout, mode="json", exclude={"items": display, "past_exercises": display},
        )
        statement = insert(workout_logs).values(
            plan_id=plan_id, day=day, details=details, updated_at=now
        )
        await self.db.execute(statement.on_conflict_do_update(
            index_elements=[workout_logs.c.plan_id, workout_logs.c.day],
            set_={"details": details, "updated_at": now},
        ))

    # nnkienn: đọc nhật ký hôm nay trên mọi phiên bản lộ trình của cùng hồ sơ
    async def workouts_on(self, profile_id: UUID, day: date) -> dict[UUID, Workout]:
        logs = workout_logs.c
        rows = await self.db.execute(
            select(logs.plan_id, logs.details).join(plans, logs.plan_id == plans.c.id)
            .where(plans.c.profile_id == profile_id, logs.day == day)
            .order_by(logs.updated_at.desc())
        )
        return {key: workout_schema.validate_python(details) for key, details in rows}

    # nnkienn: lấy chính xác các mã bài đã báo đau để loại khỏi lựa chọn sau
    async def pain_exercise_ids(self, profile_id: UUID) -> frozenset[str]:
        payload = workout_logs.c.details["pain_exercise_ids"]
        sets = await self.db.scalars(
            select(payload).join(plans, workout_logs.c.plan_id == plans.c.id).where(
                plans.c.profile_id == profile_id, payload != [],
            )
        )
        return frozenset(exercise_id for recorded in sets for exercise_id in recorded)
