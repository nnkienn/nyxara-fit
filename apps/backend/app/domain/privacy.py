from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from app.domain.auth.accounts import AdminRole

AdminAuditAction = Literal[
    "review_video",
    "review_dish",
    "create_privacy_request",
    "update_privacy_request",
    "lookup_consent_evidence",
]
PrivacyChannel = Literal["email", "in_app", "other"]
PrivacyRequestKind = Literal[
    "access",
    "correction",
    "deletion",
    "withdrawal",
    "restriction",
    "objection",
    "complaint",
    "other",
]
PrivacyRequestStatus = Literal[
    "open",
    "waiting_identity",
    "in_progress",
    "done",
    "rejected",
]
ConsentKind = Literal["health", "third_party_ai"]
ConsentAction = Literal["granted", "declined", "withdrawn"]
AccountStatus = Literal["active", "deleted", "not_found"]

VN_TZ = ZoneInfo("Asia/Ho_Chi_Minh")
RESPONSE_BUSINESS_DAYS = 2
DUE_SOON_WINDOW = timedelta(hours=24)
CLOSED_STATUSES: frozenset[PrivacyRequestStatus] = frozenset({"done", "rejected"})

# Hạn phản hồi và thực hiện lấy từ tra cứu nguồn công khai về Điều 5 NĐ 356/2025/NĐ-CP
# (docs/ops/so-yeu-cau-chu-the.md), chưa đối chiếu PDF gốc ký số.
# complaint và other áp dụng mốc chặt nhất 10 ngày để không trễ hạn xử lý.
COMPLETE_CALENDAR_DAYS: dict[PrivacyRequestKind, int] = {
    "access": 10,
    "correction": 10,
    "withdrawal": 15,
    "restriction": 15,
    "objection": 15,
    "deletion": 20,
    "complaint": 10,
    "other": 10,
}


# nnkienn: cộng số ngày làm việc theo giờ Việt Nam
def add_business_days(start: datetime, business_days: int, tz: ZoneInfo = VN_TZ) -> datetime:
    # ponytail: chỉ bỏ thứ 7 và chủ nhật theo giờ Việt Nam, chưa trừ ngày nghỉ lễ nhà nước
    if start.tzinfo is None:
        start = start.replace(tzinfo=UTC)
    current = start.astimezone(tz)
    added = 0
    while added < business_days:
        current += timedelta(days=1)
        if current.weekday() < 5:
            added += 1
    return current.astimezone(UTC)


# nnkienn: tính hạn phản hồi và hạn thực hiện theo loại yêu cầu chủ thể dữ liệu
def compute_privacy_deadlines(
    kind: PrivacyRequestKind, received_at: datetime,
) -> tuple[datetime, datetime]:
    if received_at.tzinfo is None:
        received_at = received_at.replace(tzinfo=UTC)
    respond_by = add_business_days(received_at, RESPONSE_BUSINESS_DAYS)
    complete_days = COMPLETE_CALENDAR_DAYS[kind]
    complete_by = (received_at.astimezone(VN_TZ) + timedelta(days=complete_days)).astimezone(UTC)
    return respond_by, complete_by


# nnkienn: xác định cờ quá hạn và sắp đến hạn do backend tính sẵn
def deadline_flags(
    status: PrivacyRequestStatus,
    respond_by: datetime,
    complete_by: datetime,
    now: datetime,
) -> tuple[bool, bool]:
    if status in CLOSED_STATUSES:
        return False, False
    active_deadline = respond_by if status == "open" else complete_by
    if now > active_deadline:
        return True, False
    return False, (active_deadline - now) <= DUE_SOON_WINDOW


# nnkienn: một dòng nhật ký thao tác quản trị chỉ ghi thêm
@dataclass(frozen=True)
class AdminAuditEvent:
    id: UUID
    actor_user_id: UUID
    actor_role: AdminRole
    action: AdminAuditAction
    target_kind: str
    target_id: str
    occurred_at: datetime


# nnkienn: trang kết quả nhật ký thao tác quản trị
@dataclass(frozen=True)
class AdminAuditPage:
    total: int
    limit: int
    offset: int
    items: list[AdminAuditEvent]


# nnkienn: bản ghi yêu cầu quyền riêng tư lưu trong Postgres, không có ghi chú tự do
@dataclass(frozen=True)
class PrivacyRequestRecord:
    id: UUID
    received_at: datetime
    channel: PrivacyChannel
    kind: PrivacyRequestKind
    profile_id: UUID | None
    identity_verified: bool
    respond_by: datetime
    complete_by: datetime
    status: PrivacyRequestStatus
    closed_at: datetime | None
    handled_by: UUID | None


# nnkienn: yêu cầu quyền riêng tư trả ra API kèm cờ hạn tính sẵn ở backend
@dataclass(frozen=True)
class PrivacyRequestView:
    id: UUID
    received_at: datetime
    channel: PrivacyChannel
    kind: PrivacyRequestKind
    profile_id: UUID | None
    identity_verified: bool
    respond_by: datetime
    complete_by: datetime
    status: PrivacyRequestStatus
    closed_at: datetime | None
    handled_by: UUID | None
    overdue: bool
    due_soon: bool

    # nnkienn: gắn cờ quá hạn và sắp đến hạn từ đồng hồ máy chủ
    @classmethod
    def from_record(cls, record: PrivacyRequestRecord, now: datetime) -> "PrivacyRequestView":
        overdue, due_soon = deadline_flags(
            record.status, record.respond_by, record.complete_by, now
        )
        return cls(
            id=record.id,
            received_at=record.received_at,
            channel=record.channel,
            kind=record.kind,
            profile_id=record.profile_id,
            identity_verified=record.identity_verified,
            respond_by=record.respond_by,
            complete_by=record.complete_by,
            status=record.status,
            closed_at=record.closed_at,
            handled_by=record.handled_by,
            overdue=overdue,
            due_soon=due_soon,
        )


# nnkienn: một sự kiện bằng chứng đồng ý không chứa dữ liệu sức khoẻ
@dataclass(frozen=True)
class ConsentEvidenceEvent:
    id: UUID
    kind: ConsentKind
    action: ConsentAction
    version: str
    occurred_at: datetime


# nnkienn: kết quả tra cứu bằng chứng đồng ý cho /admin/privacy
@dataclass(frozen=True)
class ConsentEvidence:
    profile_id: UUID | None
    account_status: AccountStatus
    events: list[ConsentEvidenceEvent]
