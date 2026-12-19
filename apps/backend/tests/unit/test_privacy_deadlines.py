from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from app.domain.privacy import (
    VN_TZ,
    add_business_days,
    compute_privacy_deadlines,
    deadline_flags,
)


# nnkienn: kiểm tra cộng ngày làm việc bỏ thứ 7 và chủ nhật theo giờ Việt Nam
def test_add_business_days_skips_weekends():
    # Thứ 2 10:00 giờ VN -> +2 ngày làm việc là Thứ 4 10:00 giờ VN
    monday = datetime(2026, 12, 21, 10, 0, tzinfo=VN_TZ)
    assert add_business_days(monday, 2).astimezone(VN_TZ) == datetime(
        2026, 12, 23, 10, 0, tzinfo=VN_TZ
    )

    # Thứ 5 15:30 giờ VN -> Thứ 6 (+1), bỏ Thứ 7/CN, Thứ 2 (+2)
    thursday = datetime(2026, 12, 24, 15, 30, tzinfo=VN_TZ)
    assert add_business_days(thursday, 2).astimezone(VN_TZ) == datetime(
        2026, 12, 28, 15, 30, tzinfo=VN_TZ
    )

    # Thứ 6 09:00 giờ VN -> Thứ 2 (+1), Thứ 3 (+2)
    friday = datetime(2026, 12, 25, 9, 0, tzinfo=VN_TZ)
    assert add_business_days(friday, 2).astimezone(VN_TZ) == datetime(
        2026, 12, 29, 9, 0, tzinfo=VN_TZ
    )

    # Thứ 7 08:00 giờ VN -> Thứ 2 (+1), Thứ 3 (+2)
    saturday = datetime(2026, 12, 26, 8, 0, tzinfo=VN_TZ)
    assert add_business_days(saturday, 2).astimezone(VN_TZ) == datetime(
        2026, 12, 29, 8, 0, tzinfo=VN_TZ
    )


# nnkienn: kiểm tra mốc ranh giới ngày UTC khác ngày giờ Việt Nam
def test_business_days_respects_vietnam_timezone():
    # 2026-12-25 23:00 UTC là 2026-12-26 06:00 Thứ 7 giờ VN -> +2 ngày làm việc là Thứ 3 06:00 VN
    utc_friday_night = datetime(2026, 12, 25, 23, 0, tzinfo=UTC)
    result = add_business_days(utc_friday_night, 2)
    assert result.astimezone(ZoneInfo("Asia/Ho_Chi_Minh")) == datetime(
        2026, 12, 29, 6, 0, tzinfo=VN_TZ
    )


# nnkienn: kiểm tra hạn hoàn thành theo từng loại yêu cầu chủ thể dữ liệu
@pytest.mark.parametrize(
    ("kind", "expected_days"),
    [
        ("access", 10),
        ("correction", 10),
        ("withdrawal", 15),
        ("restriction", 15),
        ("objection", 15),
        ("deletion", 20),
        ("complaint", 10),
        ("other", 10),
    ],
)
def test_compute_privacy_deadlines_by_kind(kind, expected_days):
    received = datetime(2026, 12, 21, 9, 0, tzinfo=VN_TZ)
    respond_by, complete_by = compute_privacy_deadlines(kind, received)
    assert respond_by == datetime(2026, 12, 23, 2, 0, tzinfo=UTC)
    assert complete_by == (received + timedelta(days=expected_days)).astimezone(UTC)


# nnkienn: kiểm tra cờ quá hạn và sắp đến hạn theo trạng thái xử lý
def test_deadline_flags_open_in_progress_and_closed():
    received = datetime(2026, 12, 21, 2, 0, tzinfo=UTC)
    respond_by, complete_by = compute_privacy_deadlines("access", received)

    # Mới nhận, còn hơn 24h tới hạn phản hồi
    assert deadline_flags("open", respond_by, complete_by, received + timedelta(hours=1)) == (
        False, False
    )
    # Còn dưới 24h tới hạn phản hồi
    assert deadline_flags("open", respond_by, complete_by, respond_by - timedelta(hours=12)) == (
        False, True
    )
    # Quá hạn phản hồi khi vẫn ở trạng thái open
    assert deadline_flags("open", respond_by, complete_by, respond_by + timedelta(minutes=1)) == (
        True, False
    )
    # Đã chuyển sang in_progress thì tính theo complete_by
    assert deadline_flags(
        "in_progress", respond_by, complete_by, respond_by + timedelta(hours=1)
    ) == (False, False)
    assert deadline_flags(
        "in_progress", respond_by, complete_by, complete_by - timedelta(hours=6)
    ) == (False, True)
    assert deadline_flags(
        "in_progress", respond_by, complete_by, complete_by + timedelta(minutes=1)
    ) == (True, False)
    # Đã đóng không bao giờ báo quá hạn hoặc sắp đến hạn
    assert deadline_flags(
        "done", respond_by, complete_by, complete_by + timedelta(days=3)
    ) == (False, False)
    assert deadline_flags(
        "rejected", respond_by, complete_by, complete_by + timedelta(days=3)
    ) == (False, False)
