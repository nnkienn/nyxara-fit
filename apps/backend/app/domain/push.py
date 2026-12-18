import re
from base64 import b64decode, urlsafe_b64encode
from dataclasses import dataclass
from datetime import date, datetime
from typing import Literal
from urllib.parse import urlsplit
from uuid import UUID, uuid5

from cryptography.hazmat.primitives.asymmetric import ec

from app.domain.habit_tree import StoryKey, garden_progress

PUSH_HOSTS = {"fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"}


# nnkienn: chỉ nhận URL đẩy HTTPS của nhà cung cấp trình duyệt, không nhận đầu đích tùy ý
def validate_push_endpoint(value: str) -> str:
    if any(ch.isspace() or ord(ch) < 32 or ch == "\\" for ch in value):
        raise ValueError("Địa chỉ Web Push không hợp lệ.")
    url = urlsplit(value)
    host = url.hostname or ""
    if not (
        url.scheme == "https" and (host in PUSH_HOSTS or host.endswith(".push.apple.com")
                                    or host.endswith(".notify.windows.com"))
        and url.netloc in (host, f"{host}:443") and not url.fragment
        and url.path.startswith("/") and len(url.path) > 1
    ):
        raise ValueError("Chỉ nhận địa chỉ HTTPS của dịch vụ Web Push được hỗ trợ.")
    target = f"https://{host}{url.path}"
    return f"{target}?{url.query}" if url.query else target


# nnkienn: khóa trình duyệt và khóa môi trường dùng base64url đúng chiều dài
def decode_push_key(value: str, length: int) -> bytes:
    if re.fullmatch(r"[a-zA-Z0-9_-]+={0,2}", value) is None:
        raise ValueError("Khóa Web Push sai định dạng.")
    value = value.rstrip("=")
    raw = b64decode(value + "=" * (-len(value) % 4), altchars=b"-_", validate=True)
    if len(raw) != length or encode_push_key(raw) != value:
        raise ValueError("Khóa Web Push sai chiều dài hoặc định dạng.")
    return raw


# nnkienn: mã hóa điểm và khóa theo định dạng PushManager nhận trực tiếp
def encode_push_key(value: bytes) -> str:
    return urlsafe_b64encode(value).decode().rstrip("=")


# nnkienn: xác thực khóa P-256 trên đường cong và chuẩn hóa khóa lưu trong DB
def validate_subscription_key(value: str, length: int) -> str:
    raw = decode_push_key(value, length)
    if length == 65:
        ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), raw)
    return encode_push_key(raw)


# nnkienn: chỉ trả mã hủy đăng ký và ngày gửi cuối cho trình duyệt chính chủ
@dataclass(frozen=True)
class PushSubscriptionStatus:
    id: UUID
    last_sent_day: date | None


ReminderKind = Literal["workout", "daily_checkin"]
CheckinMissing = Literal["both", "meal", "water"]
NotificationDestination = Literal["home", "workout", "journal_meal", "journal_water"]
ReminderStatusState = Literal["off", "attention", "paused", "active", "other"]
AvailableReminderAction = Literal[
    "enable", "save", "tomorrow", "week", "resume", "disable_device", "disable_all",
]


# nnkienn: giờ mặc định cho form nhắc nhở do backend giữ làm nguồn duy nhất
@dataclass(frozen=True)
class ReminderDefaults:
    preferred_time: str = "18:00"
    daily_checkin: bool = True
    daily_checkin_time: str = "20:30"
    quiet_start: str = "22:00"
    quiet_end: str = "07:00"


# nnkienn: danh sách thao tác hợp lệ theo trạng thái thiết bị và tạm dừng
def reminder_available_actions(
    enabled: bool, this_device: bool, paused: bool,
) -> tuple[AvailableReminderAction, ...]:
    actions: list[AvailableReminderAction] = ["save" if this_device else "enable"]
    if enabled:
        actions.extend(["resume"] if paused else ["tomorrow", "week"])
        if this_device:
            actions.append("disable_device")
        actions.append("disable_all")
    return tuple(actions)


# nnkienn: trạng thái tổng quan của thẻ nhắc nhở để hai giao diện không tự suy luận
def reminder_status_state(
    enabled: bool, this_device: bool, paused: bool, reason: str,
) -> ReminderStatusState:
    if not enabled:
        return "off"
    if not this_device:
        return "other"
    if paused:
        return "paused"
    if reason in ("time", "quiet", "no_plan"):
        return "attention"
    return "active"


# nnkienn: lịch theo thứ, nhắc cuối ngày và khoảng yên tĩnh theo múi giờ hồ sơ
@dataclass(frozen=True)
class ReminderOptions:
    weekdays: tuple[int, ...]
    stories: bool
    quiet_start: str | None
    quiet_end: str | None
    locale: Literal["vi", "en"]
    daily_checkin: bool = True
    daily_checkin_time: str = "20:30"

    # nnkienn: khoảng yên tĩnh gồm giờ bắt đầu và có thể vắt qua nửa đêm
    def quiet(self, value: str) -> bool:
        start, end = self.quiet_start, self.quiet_end
        if not start or not end:
            return False
        return start <= value < end if start < end else value >= start or value < end


# nnkienn: trạng thái ghi bữa và nước trong ngày theo múi giờ hồ sơ
@dataclass(frozen=True)
class DailyLogStatus:
    has_meal: bool
    has_water: bool


# nnkienn: định danh máy nhận và các lần nhắc gần nhất trong kho riêng
@dataclass
class ReminderState:
    revision: int = 0
    session_id: UUID | None = None
    subscription_id: UUID | None = None
    mobile: bool = False
    options: ReminderOptions = ReminderOptions(tuple(range(7)), True, None, None, "vi")
    paused_until: datetime | None = None
    last_day: date | None = None
    story_day: date | None = None
    story_key: str | None = None
    local_at: datetime | None = None
    local_day: date | None = None
    local_story: str | None = None
    last_checkin_day: date | None = None
    local_checkin_at: datetime | None = None
    local_checkin_day: date | None = None
    device_name: str | None = None
    expires_at: datetime | None = None
    read_inbox_ids: tuple[str, ...] = ()

    # nnkienn: tính cả lịch local đã qua để không gửi bù từ thiết bị khác
    def settle(self, now: datetime) -> None:
        if self.local_at and self.local_at <= now and self.local_day:
            self.last_day = max(self.last_day or date.min, self.local_day)
            if self.local_story and (not self.story_day or self.local_day >= self.story_day):
                self.story_key, self.story_day = self.local_story, self.local_day
            self.local_at = self.local_day = self.local_story = None
        if self.local_checkin_at and self.local_checkin_at <= now and self.local_checkin_day:
            self.last_checkin_day = max(
                self.last_checkin_day or date.min, self.local_checkin_day,
            )
            self.local_checkin_at = self.local_checkin_day = None


# nnkienn: lời nhắc và mã mở duy nhất theo phiên, ngày và phiên bản
@dataclass(frozen=True)
class WorkoutReminder:
    id: UUID
    at: datetime
    day: date
    title: str
    body: str
    story: str | None
    kind: ReminderKind = "workout"
    destination: NotificationDestination = "workout"


# nnkienn: mục hiển thị trong hộp chuông trên web và app, gom từ trạng thái thật trong ngày
@dataclass(frozen=True)
class InboxItem:
    id: str
    kind: ReminderKind
    title: str
    body: str
    destination: NotificationDestination
    at: datetime | None
    due: bool
    missing: CheckinMissing | None = None
    is_read: bool = False


# nnkienn: mẫu viết sẵn theo 12 chương Vườn nhỏ, chỉ kể tình tiết đã mở
STORY_LINES: dict[StoryKey, tuple[str, str]] = {
    "fit_bag": ("Fit tìm thấy một hạt giống trong túi áo. Mình tập nhé?",
                "Fit found a seed in a pocket. Ready to move?"),
    "first_leaves": ("Hai chiếc lá của mình đang vươn vai đón nắng!",
                     "My two little leaves are stretching in the sun!"),
    "pink_pot": ("Mình dời chậu hồng rồi. Đủ chỗ trải thảm chưa nhỉ?",
                 "I moved the pink pot. Enough room for your mat?"),
    "first_butterfly": ("Bạn bướm khởi động trước rồi đấy. Vỗ cánh nãy giờ!",
                        "Butterfly started warming up early. Look at those wings!"),
    "as_tall_as_fit": ("Mình đứng thẳng hết cỡ. Vẫn chỉ cao bằng cây!",
                       "I stood as tall as I could. Still a tie with the tree!"),
    "window_yard": ("Mình kéo rèm rồi. Hôm nay mình tập cạnh cửa sổ nhé?",
                    "I opened the curtains. How about a spot by the window?"),
    "first_flower": ("Mình vừa nở hoa. Bạn có thấy cánh hoa rung rinh không?",
                     "I just bloomed. Can you see my petals dance?"),
    "green_apple": ("Mình đếm nhịp nhé. Một, hai… suỵt, bí mật dưới tán lá!",
                    "Let me count. One, two… shh, a secret under the leaves!"),
    "first_harvest": ("Hạt táo đầu tiên đã có nhà mới bên cây cũ rồi!",
                      "Our first apple seed has a new home by the old tree!"),
    "wider_yard": ("Mình vừa nới hàng rào. Sân rộng hơn hẳn rồi!",
                   "I moved the fence. So much more space in the yard!"),
    "garden_bench": ("Mình giữ chỗ dưới tán lá cho bạn nghỉ sau buổi tập.",
                     "I saved you a shady seat for after your workout."),
    "next_harvest": ("Thêm một mùa táo, thêm một hạt nhỏ trong chậu hồng.",
                     "Another apple harvest, another seed in the pink pot."),
}


# nnkienn: chỉ thay câu nhắc đã hẹn, mỗi chương một lần và cách nhau ít nhất 7 ngày
def reminder_message(
    state: ReminderState, at: datetime, day: date, watered: int,
) -> WorkoutReminder:
    english = state.options.locale == "en"
    title = "Workout time" if english else "Đến giờ tập rồi"
    body = "Ready to move with Fit?" if english else "Mình tập cùng Fit nhé?"
    story = None
    garden = garden_progress(watered)
    key = f"{garden.mature_tree_count}.{garden.story_key}"
    if (state.options.stories
            and (not state.story_key or not state.story_key.endswith("." + garden.story_key))
            and (not state.story_day or (day - state.story_day).days >= 7)):
        story = key
        body = STORY_LINES[garden.story_key][int(english)]
    assert state.session_id is not None
    return WorkoutReminder(uuid5(state.session_id, f"{state.revision}:{day}"), at, day,
                           title, body, story, "workout", "workout")


# nnkienn: mẫu nhắc cuối ngày dễ thương theo giọng Fit và Cây, không lộ số đo hay món ăn
CHECKIN_COPY: dict[CheckinMissing, tuple[tuple[str, str], tuple[str, str]]] = {
    "both": (
        (
            "Fit hỏi thăm cuối ngày nè",
            "Hôm nay bụng có đói không nè? Bạn chưa ghi bữa ăn và chưa uống nước với Fit đó, "
            "uống ngụm nước rồi ghé ghi nhẹ nhé!",
        ),
        (
            "Fit’s gentle evening check-in",
            "How’s your tummy today? You haven’t logged a meal or water yet — grab a sip and "
            "drop a quick note with Fit!",
        ),
    ),
    "meal": (
        (
            "Hôm nay bạn ăn gì ngon nè?",
            "Sắp hết ngày rồi mà Fit chưa thấy bữa ăn nào của bạn. Ghi nhanh vài giây trước "
            "khi nghỉ ngơi nhé!",
        ),
        (
            "What tasty food did you have?",
            "The day is winding down and Fit hasn’t seen a meal yet. Log a quick bite before "
            "you rest!",
        ),
    ),
    "water": (
        (
            "Cây nhỏ nhắc uống nước nè",
            "Lá cây đang chờ nước tưới, bạn cũng nhớ uống thêm ly nước rồi ghi lại trước "
            "khi đi ngủ nha!",
        ),
        (
            "Little Tree’s water nudge",
            "My leaves are thirsty and you might be too — have a glass of water and log it "
            "before bed!",
        ),
    ),
}

# nnkienn: lời nhắn nhẹ ban ngày trong hộp chuông trước giờ nhắc cuối ngày
DAYTIME_CHECKIN_COPY: dict[CheckinMissing, tuple[tuple[str, str], tuple[str, str]]] = {
    "both": (
        (
            "Nhớ ăn đủ bữa và uống nước nha",
            "Hôm nay bạn chưa ghi bữa ăn và nước uống. Fit sẽ nhắc nhẹ lúc {time} nếu bạn quên!",
        ),
        (
            "Remember to eat & hydrate",
            "No meal or water logged yet today. Fit will send a gentle nudge at {time} if needed!",
        ),
    ),
    "meal": (
        (
            "Chưa thấy bữa ăn hôm nay nè",
            "Ăn gì ngon nhớ kể Fit nghe nha. Fit sẽ nhắc nhẹ lúc {time} nếu bạn vẫn chưa ghi!",
        ),
        (
            "No meals logged yet today",
            "Tell Fit what you ate when you have a moment. Evening nudge is set for {time}!",
        ),
    ),
    "water": (
        (
            "Cây nhỏ đang đợi bạn uống nước",
            "Hôm nay bạn chưa ghi ly nước nào. Uống ngụm nước tươi tỉnh nhé, "
            "Fit sẽ nhắc lúc {time}!",
        ),
        (
            "Little Tree is waiting for water",
            "You haven’t logged water yet today. Grab a refreshing sip — "
            "evening nudge is at {time}!",
        ),
    ),
}


# nnkienn: phân loại phần còn thiếu trong ngày để chọn câu nhắc phù hợp
def checkin_missing(status: DailyLogStatus) -> CheckinMissing | None:
    if not status.has_meal and not status.has_water:
        return "both"
    if not status.has_meal:
        return "meal"
    if not status.has_water:
        return "water"
    return None


# nnkienn: tạo lời nhắc cuối ngày dễ thương với đích mở đúng phần ăn hoặc nước
def daily_checkin_message(
    state: ReminderState, at: datetime, day: date, missing: CheckinMissing,
) -> WorkoutReminder:
    english = state.options.locale == "en"
    title, body = CHECKIN_COPY[missing][int(english)]
    destination: NotificationDestination = "journal_water" if missing == "water" else "journal_meal"
    assert state.session_id is not None
    return WorkoutReminder(
        uuid5(state.session_id, f"checkin:{state.revision}:{day}"),
        at, day, title, body, None, "daily_checkin", destination,
    )
