from dataclasses import replace
from datetime import UTC, datetime, timedelta
from uuid import uuid4

from app.domain.habit_tree import STORIES
from app.domain.push import ReminderState, reminder_message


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
