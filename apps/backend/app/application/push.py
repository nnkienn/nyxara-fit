from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time, timedelta
from typing import Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from app.application.auth.authorization import authorize
from app.application.health.profile import HEALTH_CONSENT_VERSION, require_health
from app.domain.auth.accounts import Actor
from app.domain.errors import HealthConflict, InvalidProfile, NotFound, PushUnavailable
from app.domain.health.profile import HealthProfile
from app.domain.ports.health import HealthStore
from app.domain.ports.push import PushStore, PushSubscription
from app.domain.push import (
    CHECKIN_COPY,
    DAYTIME_CHECKIN_COPY,
    AvailableReminderAction,
    CheckinMissing,
    DailyLogStatus,
    InboxItem,
    NotificationDestination,
    PushSubscriptionStatus,
    ReminderDefaults,
    ReminderOptions,
    ReminderState,
    ReminderStatusState,
    WorkoutReminder,
    checkin_missing,
    daily_checkin_message,
    reminder_available_actions,
    reminder_message,
    reminder_status_state,
)

Action = Literal["enable_local", "save", "disable_device", "disable_all", "tomorrow", "week",
                 "resume", "sync"]
Reason = Literal["disabled", "time", "quiet", "paused", "no_plan", "scheduled", "no_session"]


# nnkienn: hợp đồng trả sẵn trạng thái, lịch, nhắc cuối ngày, hộp chuông và đích mở
@dataclass(frozen=True)
class ReminderView:
    revision: int
    enabled: bool
    this_device: bool
    selected_device: str | None
    options: ReminderOptions
    preferred_time: str | None
    timezone: str
    paused_until: datetime | None
    reason: Reason
    next_reminder: WorkoutReminder | None
    remaining: int
    destination: NotificationDestination
    public_key: str | None
    next_checkin: WorkoutReminder | None = None
    inbox: list[InboxItem] = field(default_factory=list)
    unread_count: int = 0
    available_actions: tuple[AvailableReminderAction, ...] = ()
    status_state: ReminderStatusState = "off"
    defaults: ReminderDefaults = field(default_factory=ReminderDefaults)
    workout_in_quiet: bool = False
    checkin_in_quiet: bool = False


# nnkienn: cùng quy tắc xét lịch cho web, lịch cục bộ và bấm mở
async def eligible_dates(
    health: HealthStore, profile_id: UUID, now: datetime,
) -> tuple[HealthProfile, list[date]] | None:
    if await health.consent_version(profile_id) != HEALTH_CONSENT_VERSION:
        return None
    record = await health.health_profile(profile_id)
    if record is None:
        return None
    profile, revision = record
    today = now.astimezone(ZoneInfo(profile.timezone)).date()
    screening = await health.latest_screening(profile_id)
    if screening is None or screening.result == "stop":
        return profile, []
    week = today - timedelta(days=today.weekday())
    next_week = week + timedelta(days=7)
    plans = [item for item in (
        await health.plan(profile_id, week, revision, screening),
        await health.plan(profile_id, next_week, revision, screening),
    ) if item]
    if not plans:
        return profile, []
    logged = await health.workout_days(profile_id, today, next_week + timedelta(days=6))
    days = sorted({item.day for plan in plans for item in plan.sessions
                   if item.day >= today and item.day not in logged
                   and any(exercise.exercise_id for exercise in item.items)})
    return profile, days


# nnkienn: đổi chuỗi giờ địa phương HH:MM sang mốc UTC, bỏ qua giờ không tồn tại khi đổi DST
def scheduled_clock_at(timezone: str, day: date, clock: str) -> datetime | None:
    parts = clock.split(":")
    if len(parts) != 2:
        return None
    hour, minute = int(parts[0]), int(parts[1])
    zone = ZoneInfo(timezone)
    local = datetime.combine(day, time(hour, minute), zone)
    instant = local.astimezone(UTC)
    return instant if instant.astimezone(zone) == local else None


# nnkienn: loại giờ không tồn tại khi đổi giờ mùa hè và chỉ nhắc một lần khi trùng giờ
def scheduled_at(profile: HealthProfile, day: date) -> datetime | None:
    if profile.preferred_time is None:
        return None
    zone = ZoneInfo(profile.timezone)
    local = datetime.combine(day, profile.preferred_time, zone)
    instant = local.astimezone(UTC)
    return instant if instant.astimezone(zone) == local else None


# nnkienn: lên lịch nhắc ăn uống cuối ngày, bỏ qua khi đã ghi đủ bữa ăn và nước
def schedule_daily_checkin(
    timezone: str, state: ReminderState, today: date, status: DailyLogStatus, now: datetime,
    *, worker: bool = False,
) -> tuple[date, datetime, CheckinMissing] | None:
    if (not state.session_id or not state.options.daily_checkin
            or state.options.quiet(state.options.daily_checkin_time)):
        return None
    candidates = [today] if worker else [today, today + timedelta(days=1)]
    for day in candidates:
        missing: CheckinMissing | None = checkin_missing(status) if day == today else "both"
        if missing is None:
            continue
        at = scheduled_clock_at(timezone, day, state.options.daily_checkin_time)
        if (not at
                or (state.last_checkin_day and day <= state.last_checkin_day)
                or (state.paused_until and at < state.paused_until)
                or (state.expires_at and at >= state.expires_at)):
            continue
        if not state.mobile and state.local_checkin_day == day:
            continue
        if worker:
            if at <= now < at + timedelta(minutes=5):
                return day, at, missing
        elif at > now:
            return day, at, missing
    return None


# nnkienn: tổng hợp hộp chuông hôm nay từ dữ liệu ăn uống và lịch tập thật của hồ sơ
def build_inbox(
    profile: HealthProfile | None, days: list[date], state: ReminderState,
    today: date, status: DailyLogStatus, now: datetime,
) -> list[InboxItem]:
    if profile is None:
        return []
    english = state.options.locale == "en"
    read_ids = frozenset(state.read_inbox_ids)
    items: list[InboxItem] = []
    missing = checkin_missing(status)
    if missing is not None:
        checkin_at = scheduled_clock_at(profile.timezone, today, state.options.daily_checkin_time)
        is_due = bool(checkin_at and now >= checkin_at)
        destination: NotificationDestination = (
            "journal_water" if missing == "water" else "journal_meal"
        )
        if is_due:
            title, body = CHECKIN_COPY[missing][int(english)]
        else:
            title, template = DAYTIME_CHECKIN_COPY[missing][int(english)]
            body = template.replace("{time}", state.options.daily_checkin_time)
        item_id = f"checkin:{today.isoformat()}:{missing}"
        items.append(InboxItem(
            id=item_id,
            kind="daily_checkin",
            title=title,
            body=body,
            destination=destination,
            at=checkin_at if state.options.daily_checkin else None,
            due=is_due,
            missing=missing,
            is_read=item_id in read_ids,
        ))
    if today in days:
        workout_at = scheduled_at(profile, today)
        workout_due = bool(workout_at and now >= workout_at)
        title = "Today’s workout" if english else "Buổi tập hôm nay"
        body = (
            "Your planned workout is ready whenever you are."
            if english else "Bạn có buổi tập trong lịch hôm nay, sẵn sàng lúc nào mình tập nhé!"
        )
        item_id = f"workout:{today.isoformat()}"
        items.append(InboxItem(
            id=item_id,
            kind="workout",
            title=title,
            body=body,
            destination="workout",
            at=workout_at,
            due=workout_due,
            is_read=item_id in read_ids,
        ))
    items.sort(key=lambda item: not item.due)
    return items


# nnkienn: áp dụng quyền tắt, khoảng yên tĩnh, giới hạn ngày và phiên trước khi chọn truyện
def schedule(
    profile: HealthProfile, days: list[date], state: ReminderState, now: datetime,
    *, worker: bool = False,
) -> tuple[Reason, list[tuple[date, datetime]]]:
    if not state.session_id:
        return "disabled", []
    if not profile.preferred_time:
        return "time", []
    if state.options.quiet(profile.preferred_time.strftime("%H:%M")):
        return "quiet", []
    upcoming = []
    for day in days:
        at = scheduled_at(profile, day)
        if (not at or day.weekday() not in state.options.weekdays
                or (state.last_day and day <= state.last_day)
                or (state.paused_until and at < state.paused_until)
                or (state.expires_at and at >= state.expires_at)):
            continue
        if not state.mobile and state.local_day == day:
            continue
        if worker:
            if at <= now < at + timedelta(minutes=5):
                upcoming.append((day, at))
        elif at > now:
            upcoming.append((day, at))
    if state.paused_until and state.paused_until > now:
        return "paused", upcoming
    if not days:
        return "no_plan", []
    return ("scheduled" if upcoming else "no_session"), upcoming


# nnkienn: kiểm tra xung đột giữa thao tác trên nhiều máy
def check_revision(state: ReminderState, revision: int | None) -> None:
    if state.revision != revision:
        raise HealthConflict("Cài đặt đã thay đổi trên máy khác. Hãy tải lại.")


# nnkienn: áp dụng quyền chính chủ trước khi truy cập đăng ký trình duyệt
class PushService:
    # nnkienn: dùng khóa VAPID công khai đã nạp trong cấu hình
    def __init__(self, store: PushStore, public_key: str | None, health: HealthStore) -> None:
        self.store = store
        self.public_key = public_key
        self.health = health

    # nnkienn: trả khóa công khai và đăng ký của phiên hiện tại
    async def settings(self, actor: Actor) -> tuple[str | None, list[PushSubscriptionStatus]]:
        authorize(actor, "push_preferences", actor.profile_id)
        return self.public_key, await self.store.list_for(actor.profile_id)

    # nnkienn: chỉ nhận đăng ký khi backend đã bật Web Push
    async def subscribe(
        self, actor: Actor, endpoint: str, p256dh: str, auth: str,
        revision: int, options: ReminderOptions | None, preferred_time: str | None,
    ) -> PushSubscriptionStatus:
        profile_id = actor.profile_id
        authorize(actor, "push_preferences", profile_id)
        if self.public_key is None:
            raise PushUnavailable("Máy chủ chưa bật thông báo trên web.")
        async with self.health.transaction():
            await self.health.lock_profile(profile_id)
            state = await self.store.preferences(profile_id)
            check_revision(state, revision)
            if options:
                await self._edit(profile_id, state, options, preferred_time)
            saved = await self.store.save(profile_id, endpoint, p256dh, auth)
            await self.store.clear_web(profile_id, saved.id)
            state.session_id, state.subscription_id = actor.session_id, saved.id
            state.mobile = False
            state.revision += 1
            await self.store.persist(profile_id, state)
            return saved

    # nnkienn: bỏ đăng ký của chính chủ theo mã
    async def unsubscribe(self, actor: Actor, subscription_id: UUID) -> None:
        authorize(actor, "push_preferences", actor.profile_id)
        async with self.health.transaction():
            await self.health.lock_profile(actor.profile_id)
            state = await self.store.preferences(actor.profile_id)
            if state.subscription_id == subscription_id:
                state.session_id = state.subscription_id = None
                state.revision += 1
                await self.store.persist(actor.profile_id, state)
            await self.store.remove(actor.profile_id, subscription_id)

    # nnkienn: cập nhật nguồn giờ nhắc duy nhất và tùy chọn đã kiểm tra
    async def _edit(
        self, profile_id: UUID, state: ReminderState, options: ReminderOptions,
        preferred_time: str | None,
    ) -> None:
        await require_health(self.health, profile_id)
        if preferred_time is None:
            raise InvalidProfile("Hãy chọn giờ nhắc tập.")
        await self.health.save_reminder_time(profile_id, preferred_time + ":00")
        state.options = options

    # nnkienn: khóa một hồ sơ khi đổi máy, tắt hoặc cấp lịch gần nhất cho Expo
    async def preferences(
        self, actor: Actor, *, action: Action | None = None, revision: int | None = None,
        options: ReminderOptions | None = None, preferred_time: str | None = None,
        opened: UUID | None = None,
    ) -> ReminderView:
        profile_id = actor.profile_id
        authorize(actor, "push_preferences", profile_id)
        now = datetime.now(UTC)
        async with self.health.transaction():
            await self.health.lock_profile(profile_id)
            state = await self.store.preferences(profile_id)
            state.settle(now)
            if action and action != "sync":
                check_revision(state, revision)
                if action in ("save", "enable_local"):
                    if not options:
                        raise InvalidProfile("Thiếu tùy chọn nhắc tập.")
                    await self._edit(profile_id, state, options, preferred_time)
                if action == "disable_device" and state.session_id != actor.session_id:
                    raise HealthConflict("Máy nhận đã thay đổi.")
                if action in ("disable_all", "disable_device", "enable_local"):
                    await self.store.clear_web(profile_id)
                    if state.local_at and state.session_id != actor.session_id:
                        # Máy cũ có thể ngoại tuyến. Không cấp lại lượt đã đặt trên máy đó.
                        state.settle(state.local_at)
                    if state.local_checkin_at and state.session_id != actor.session_id:
                        state.settle(state.local_checkin_at)
                    if action != "enable_local":
                        state.local_at = state.local_day = state.local_story = None
                        state.local_checkin_at = state.local_checkin_day = None
                        state.paused_until = None
                    state.subscription_id = None
                    state.mobile = action == "enable_local"
                    state.session_id = actor.session_id if state.mobile else None
                if action in ("tomorrow", "week"):
                    profile, _ = await require_health(self.health, profile_id)
                    zone = ZoneInfo(profile.timezone)
                    local = now.astimezone(zone)
                    end = (datetime.combine(local.date() + timedelta(days=1), time.min, zone)
                           if action == "tomorrow" else local + timedelta(days=7))
                    state.paused_until = end.astimezone(UTC)
                elif action == "resume":
                    state.paused_until = None
                state.revision += 1
                await self.store.persist(profile_id, state)
                state = await self.store.preferences(profile_id)
            result = await eligible_dates(self.health, profile_id, now)
            profile, days = result if result else (None, [])
            mine = state.session_id == actor.session_id
            zone = profile.timezone if profile else "Asia/Ho_Chi_Minh"
            today = now.astimezone(ZoneInfo(zone)).date()
            reason, upcoming = (schedule(profile, days, state, now)
                                if profile else ("disabled", []))
            message = None
            if upcoming:
                day, at = upcoming[0]
                total = await self.store.watered(profile_id, today)
                message = reminder_message(state, at, day, total)
            daily_status = (await self.store.daily_log_status(profile_id, today)
                            if profile else DailyLogStatus(False, False))
            checkin_slot = (schedule_daily_checkin(zone, state, today, daily_status, now)
                            if profile else None)
            checkin_msg = (daily_checkin_message(state, checkin_slot[1], checkin_slot[0],
                                                 checkin_slot[2])
                           if checkin_slot else None)
            if action == "sync" and mine and state.mobile:
                state.local_at = message.at if message else None
                state.local_day = message.day if message else None
                state.local_story = message.story if message else None
                state.local_checkin_at = checkin_msg.at if checkin_msg else None
                state.local_checkin_day = checkin_msg.day if checkin_msg else None
                await self.store.persist(profile_id, state)
            destination: NotificationDestination = "home"
            if mine and opened and profile:
                if today in days:
                    due = scheduled_at(profile, today)
                    if (due and due <= now < due + timedelta(minutes=30)
                            and (not state.paused_until or state.paused_until <= now)
                            and reminder_message(state, due, today, 0).id == opened):
                        destination = "workout"
                if destination == "home":
                    checkin_due = scheduled_clock_at(
                        profile.timezone, today, state.options.daily_checkin_time,
                    )
                    missing = checkin_missing(daily_status)
                    if (missing and checkin_due
                            and checkin_due <= now < checkin_due + timedelta(minutes=30)
                            and (not state.paused_until or state.paused_until <= now)
                            and daily_checkin_message(
                                state, checkin_due, today, missing,
                            ).id == opened):
                        destination = "journal_water" if missing == "water" else "journal_meal"
            inbox = build_inbox(profile, days, state, today, daily_status, now)
            paused_until = (
                state.paused_until if state.paused_until and state.paused_until > now else None
            )
            preferred = (
                profile.preferred_time.strftime("%H:%M") if profile and profile.preferred_time
                else None
            )
            enabled = bool(state.session_id)
            paused = paused_until is not None
            return ReminderView(
                state.revision, enabled, mine, state.device_name, state.options,
                preferred, zone, paused_until,
                reason, message, len(upcoming), destination, self.public_key,
                checkin_msg, inbox,
                unread_count=sum(not item.is_read for item in inbox),
                available_actions=reminder_available_actions(enabled, mine, paused),
                status_state=reminder_status_state(enabled, mine, paused, reason),
                defaults=ReminderDefaults(),
                workout_in_quiet=bool(preferred and state.options.quiet(preferred)),
                checkin_in_quiet=bool(
                    state.options.daily_checkin
                    and state.options.quiet(state.options.daily_checkin_time)
                ),
            )

    # nnkienn: đánh dấu đã đọc mục hộp chuông theo hồ sơ để đồng bộ web và mobile
    async def mark_inbox_read(
        self, actor: Actor, item_ids: list[str] | None = None, *, mark_all: bool = False,
    ) -> ReminderView:
        profile_id = actor.profile_id
        authorize(actor, "push_preferences", profile_id)
        now = datetime.now(UTC)
        async with self.health.transaction():
            await self.health.lock_profile(profile_id)
            state = await self.store.preferences(profile_id)
            state.settle(now)
            result = await eligible_dates(self.health, profile_id, now)
            profile, days = result if result else (None, [])
            zone = profile.timezone if profile else "Asia/Ho_Chi_Minh"
            today = now.astimezone(ZoneInfo(zone)).date()
            daily_status = (await self.store.daily_log_status(profile_id, today)
                            if profile else DailyLogStatus(False, False))
            current_inbox = build_inbox(profile, days, state, today, daily_status, now)
            to_add = [item.id for item in current_inbox] if mark_all else list(item_ids or [])
            merged: list[str] = list(state.read_inbox_ids)
            for item_id in to_add:
                if item_id and item_id not in merged:
                    merged.append(item_id)
            state.read_inbox_ids = tuple(merged[-60:])
            await self.store.persist(profile_id, state)
        return await self.preferences(actor)


# nnkienn: chỉ thử gửi trong cửa sổ ngắn quanh giờ nhắc theo ngày của hồ sơ
def due_workout_day(profile: HealthProfile, now: datetime) -> date | None:
    today = now.astimezone(ZoneInfo(profile.timezone)).date()
    at = scheduled_at(profile, today)
    return today if at and at <= now < at + timedelta(minutes=5) else None


# nnkienn: chỉ khóa hồ sơ trong cửa sổ 5 phút quanh giờ nhắc ăn uống cuối ngày
def due_checkin_day(
    profile: HealthProfile, options: ReminderOptions, now: datetime,
) -> date | None:
    if not options.daily_checkin:
        return None
    today = now.astimezone(ZoneInfo(profile.timezone)).date()
    at = scheduled_clock_at(profile.timezone, today, options.daily_checkin_time)
    return today if at and at <= now < at + timedelta(minutes=5) else None


# nnkienn: chốt đăng ký đủ điều kiện trong một giao dịch ngắn với hồ sơ
async def pending_reminders(
    health: HealthStore, store: PushStore, profile_id: UUID, now: datetime,
) -> tuple[WorkoutReminder, PushSubscription] | None:
    async with health.transaction():
        try:
            await health.lock_profile(profile_id)
        except NotFound:
            return None
        result = await eligible_dates(health, profile_id, now)
        if not result or not result[1]:
            return None
        state = await store.preferences(profile_id)
        state.settle(now)
        if not state.subscription_id or state.mobile:
            return None
        _, upcoming = schedule(*result, state, now, worker=True)
        if not upcoming:
            return None
        day, at = upcoming[0]
        subscription = await store.pending(profile_id, state.subscription_id)
        if subscription:
            total = await store.watered(profile_id, day)
            return reminder_message(state, at, day, total), subscription
        return None


# nnkienn: kiểm tra bữa ăn và nước cuối ngày trong giao dịch ngắn trước khi gửi Web Push
async def pending_daily_checkin(
    health: HealthStore, store: PushStore, profile_id: UUID, now: datetime,
) -> tuple[WorkoutReminder, PushSubscription] | None:
    async with health.transaction():
        try:
            await health.lock_profile(profile_id)
        except NotFound:
            return None
        if await health.consent_version(profile_id) != HEALTH_CONSENT_VERSION:
            return None
        record = await health.health_profile(profile_id)
        if record is None:
            return None
        profile, _ = record
        state = await store.preferences(profile_id)
        state.settle(now)
        if not state.subscription_id or state.mobile or not state.options.daily_checkin:
            return None
        today = now.astimezone(ZoneInfo(profile.timezone)).date()
        status = await store.daily_log_status(profile_id, today)
        slot = schedule_daily_checkin(profile.timezone, state, today, status, now, worker=True)
        if slot is None:
            return None
        day, at, missing = slot
        subscription = await store.pending(profile_id, state.subscription_id)
        if subscription:
            return daily_checkin_message(state, at, day, missing), subscription
        return None
