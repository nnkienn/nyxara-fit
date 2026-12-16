from dataclasses import replace
from datetime import UTC, datetime, timedelta
from uuid import uuid4

from app.domain.habit_tree import STORIES
from app.domain.push import (
    DailyLogStatus,
    ReminderState,
    checkin_missing,
    daily_checkin_message,
    reminder_message,
)


# nnkienn: chương mở đầu, giới hạn tuần, không tiết lộ tên quả sớm và tắt lời kể
def test_reminder_story_limits():
    at = datetime(2026, 12, 7, 11, tzinfo=UTC)
    state = ReminderState(session_id=uuid4())
    for watered, key, _, _ in STORIES:
        message = reminder_message(state, at, at.date(), watered)
        assert message.story and message.story.endswith("." + key)
        if watered == 18:
            assert "táo" not in message.body
    state.story_day = at.date()
    state.story_key = "0.fit_bag"
    assert reminder_message(state, at, at.date() + timedelta(days=6), 7).story is None
    week = at + timedelta(days=7)
    assert reminder_message(state, week, week.date(), 0).story is None
    story = reminder_message(state, week, week.date(), 7)
    assert story.story == "0.as_tall_as_fit"
    state.options = replace(state.options, stories=False)
    plain = reminder_message(state, week, week.date(), 7)
    assert plain.story is None and plain.body != story.body
    assert plain.id == story.id and plain.at == story.at


# nnkienn: nhắc cuối ngày phân biệt thiếu ăn, thiếu nước, thiếu cả hai và đúng đích mở
def test_daily_checkin_messages_and_destinations():
    at = datetime(2026, 12, 7, 13, 30, tzinfo=UTC)
    assert checkin_missing(DailyLogStatus(False, False)) == "both"
    assert checkin_missing(DailyLogStatus(False, True)) == "meal"
    assert checkin_missing(DailyLogStatus(True, False)) == "water"
    assert checkin_missing(DailyLogStatus(True, True)) is None

    state = ReminderState(session_id=uuid4())
    both = daily_checkin_message(state, at, at.date(), "both")
    meal = daily_checkin_message(state, at, at.date(), "meal")
    water = daily_checkin_message(state, at, at.date(), "water")
    assert both.kind == "daily_checkin" and both.destination == "journal_meal"
    assert meal.destination == "journal_meal"
    assert water.destination == "journal_water"
    assert "nước" in water.body and "bữa" in meal.body and "nước" in both.body

    state.options = replace(state.options, locale="en")
    en_water = daily_checkin_message(state, at, at.date(), "water")
    assert en_water.destination == "journal_water" and "water" in en_water.body.lower()
