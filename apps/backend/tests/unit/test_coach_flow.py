import json
from datetime import UTC, date, datetime
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest

from app.application.coach import (
    CoachTools,
    coach_answer,
    describe_pending_meal_items,
    explicit_calls,
    explicit_tool,
    food_answer,
    meal_description,
    meal_intent,
    parse_framing,
    strip_unsourced_sentences,
)
from app.application.nutrition.meals import MealMention, MealSuggestion, grounded, text_mentions
from app.domain.nutrition.meals import FoodLabel, Meal, MealMacros, MealPortion, meal_item
from app.domain.ports.llm import ToolReply, ToolRequest
from app.presentation.cli.eval_coach import evaluate_coach_e2e
from app.presentation.cli.eval_meals import ACTOR, preview_service


# nnkienn: kiểm tra grounded khớp theo tập từ cụm, ưu tiên tên người dùng và lọc lượng bịa
def test_grounded_matches_phrase_and_strips_invented_amount():
    expanded = grounded(
        MealMention(name="trà sữa trân châu", quantity=1, unit="ly"),
        "vừa uống 1 ly trà sữa",
    )
    assert expanded == MealMention(name="trà sữa", quantity=1.0, unit="ly")

    shortened = grounded(
        MealMention(name="trà sữa", quantity=1, unit="ly"),
        "hồi nãy làm ly trà sữa trân châu",
    )
    assert shortened == MealMention(name="trà sữa trân châu", quantity=1.0, unit="ly")

    unaccented = grounded(
        MealMention(name="trứng luộc", quantity=2, unit="quả"),
        "an 2 qua trung ga luoc",
    )
    assert unaccented == MealMention(name="trung ga luoc", quantity=2.0, unit="quả")

    hallucinated_unit = grounded(
        MealMention(name="bánh mì trứng", quantity=1, unit="ổ"),
        "thêm món bánh mì trứng",
    )
    assert hallucinated_unit == MealMention(name="bánh mì trứng", quantity=None, unit=None)

    with pytest.raises(ValueError, match="không khớp"):
        grounded(MealMention(name="cơm gà", quantity=1, unit="đĩa"), "ăn 1 tô phở bò")


# nnkienn: kiểm tra EATING_PREFIX không cắt chữ đầu tên món khi nhập trực tiếp
def test_text_mentions_preserves_food_names_starting_with_verb_letters():
    assert text_mentions("anh đào 100g", {}) == [
        MealMention(name="anh đào", quantity=100.0, unit="g")
    ]
    assert text_mentions("mam tom", {}) == [MealMention(name="mam tom", quantity=None, unit=None)]
    assert text_mentions("xu hào 100g", {}) == [
        MealMention(name="xu hào", quantity=100.0, unit="g")
    ]
    assert text_mentions("ăn anh đào", {}) == [
        MealMention(name="anh đào", quantity=None, unit=None)
    ]


# nnkienn: kiểm tra nhận lệnh ghi món tự nhiên và tra macro mà không làm hỏng nước lọc hay câu hỏi
@pytest.mark.parametrize(
    ("text", "expected_tool", "expected_meal_intent"),
    [
        ("thêm món bánh mì trứng", "meal", True),
        ("them mon banh mi thit", "meal", True),
        ("cho mình thêm 1 tô bún bò", "meal", True),
        ("hồi nãy làm ly trà sữa trân châu", "meal", True),
        ("vừa xơi 2 cái bánh bao", "meal", True),
        ("mới chén 1 tô phở bò", "meal", True),
        ("chén hết đĩa cơm tấm", "meal", True),
        ("uống 1 ly nước lọc", "water", False),
        ("thêm 1 ly nữa", "water", False),
        ("lam 2 coc nua nha", "water", False),
        ("1 quả trứng có bao nhiêu protein?", "food", False),
        ("ức gà luộc bn đạm", "food", False),
        ("cơm trắng có bao nhiêu tinh bột", "food", False),
        ("hôm nay mình còn thiếu bao nhiêu đạm?", "nutrition", False),
        ("phở bò bao nhiêu calo", "food", False),
        ("xôi xéo bao nhiêu calo", "food", False),
        ("chén cơm bao nhiêu calo", "food", False),
        ("ăn gì để tăng cơ?", None, False),
        ("làm sao để giảm cân?", None, False),
        ("mình không ăn phở", None, False),
        ("ăn đạm nhiều có tốt không?", None, False),
        ("anh đào 100g", None, False),
        ("mam tom", None, False),
        ("xu hào 100g", None, False),
        ("ăn anh đào", "meal", True),
        ("thêm bài plank vào lịch", None, False),
        ("cho mình thêm thông tin về squat", None, False),
        ("thêm 1 buổi tập", None, False),
    ],
)
def test_meal_intent_and_explicit_tool_routing(text, expected_tool, expected_meal_intent):
    assert explicit_tool(text) == expected_tool
    assert meal_intent(text) == expected_meal_intent
    if expected_tool is None:
        calls, _ = explicit_calls(text)
        assert all(call.tool != "meal" for call in calls)


# nnkienn: kiểm tra câu hỏi làm rõ món gần giống không hứa hẹn nút chọn không tồn tại trong chat
def test_describe_pending_meal_items_gives_actionable_example():
    meals = preview_service(None, None, "bge-m3")
    candidates = (meals.foods["trung-chien"], meals.foods["trung-luoc"])
    item = MealSuggestion(
        name="trứng",
        portion_text="2 quả",
        quantity=2.0,
        unit="quả",
        candidates=candidates,
    )
    vi_notes = describe_pending_meal_items([item], meals.foods, "vi")
    assert len(vi_notes) == 1
    assert "bên dưới" not in vi_notes[0]
    assert "2 quả trứng gà luộc" in vi_notes[0] and "Nhật ký" in vi_notes[0]

    en_notes = describe_pending_meal_items([item], meals.foods, "en")
    assert len(en_notes) == 1
    assert "below" not in en_notes[0]
    assert "2 quả trứng gà luộc" in en_notes[0] and "Journal" in en_notes[0]


# nnkienn: kiểm tra bỏ riêng câu có số đo thiếu nguồn và giữ phần lời khuyên còn lại
def test_strip_unsourced_sentences():
    mixed = "Bạn nên ưu tiên ức gà, trứng và cá nạc nhé. Mỗi ngày cần khoảng 130 g đạm."
    assert strip_unsourced_sentences(mixed, "") == "Bạn nên ưu tiên ức gà, trứng và cá nạc nhé."
    assert strip_unsourced_sentences("Tập 30 phút mỗi ngày.", "") is None
    assert strip_unsourced_sentences("Mình chẩn đoán bạn thiếu đạm.", "") is None


# nnkienn: kiểm tra parse_framing chặn trạng thái nội bộ, số bịa và nhận đã lưu sai
def test_parse_framing_guards():
    sources = "Mình đã chuẩn bị 1 tô phở bò · 440 kcal. Bạn kiểm tra rồi xác nhận nha."
    assert parse_framing("Chào bạn, mình xem giúp nhé!", sources, acted=False) == (
        "Chào bạn, mình xem giúp nhé!",
        None,
    )
    two_lines = "Mình chuẩn bị cho bạn nè!\nChúc bạn ăn ngon nha."
    assert parse_framing(two_lines, sources, acted=False) == (
        "Mình chuẩn bị cho bạn nè!",
        "Chúc bạn ăn ngon nha.",
    )
    assert parse_framing("Mình đã lưu bữa này rồi nha!", sources, acted=False) == (None, None)
    assert parse_framing("Mình đã ghi xong rồi nha!", sources, acted=True) == (
        "Mình đã ghi xong rồi nha!",
        None,
    )
    assert parse_framing("review", sources, acted=False) == (None, None)
    assert parse_framing("Bữa này khoảng 600 kcal nha!", sources, acted=False) == (None, None)
    assert parse_framing("Bữa này 440 kcal, bạn kiểm tra nha!", sources, acted=False) == (
        "Bữa này 440 kcal, bạn kiểm tra nha!",
        None,
    )
    # Tối đa một câu hỏi lại trong một lời (05-chat-ai §10)
    assert parse_framing("Bạn có mệt không? Bạn ăn chưa?", sources, acted=False) == (None, None)
    assert parse_framing("Bạn có mệt không?\nBạn ăn chưa?", sources, acted=False) == (None, None)
    assert parse_framing("Bạn có mệt không?\nNhớ uống nước nha.", sources, acted=False) == (
        "Bạn có mệt không?",
        "Nhớ uống nước nha.",
    )


# nnkienn: kiểm tra định dạng meal_description dùng khẩu phần nói và ẩn ngày hôm nay
def test_meal_description_uses_spoken_portion_and_hides_today():
    egg = FoodLabel("Trứng gà luộc", 155, 100, "g", macros=MealMacros(12.58, 10.61, 1.12))
    rice = FoodLabel("Cơm trắng", 130, 100, "g", macros=MealMacros(2.69, 0.28, 28.17))
    meal = Meal(
        uuid4(),
        date(2026, 12, 18),
        datetime(2026, 12, 18, 12, 0, tzinfo=UTC),
        (
            meal_item(egg, 100, MealPortion("trung-luoc", 2, "quả")),
            meal_item(rice, 158, MealPortion("com-trang", 1, "chén")),
        ),
        360,
    )
    assert meal_description(meal, today=date(2026, 12, 18)) == (
        "2 quả trứng gà luộc · 155 kcal, 1 chén cơm trắng · 205 kcal"
    )
    assert meal_description(meal, today=date(2026, 12, 19)) == (
        "bữa ngày 18/12 gồm 2 quả trứng gà luộc · 155 kcal, 1 chén cơm trắng · 205 kcal"
    )


# nnkienn: kiểm tra food_answer trả đủ gram, calo, macro và khẩu phần nói được
@pytest.mark.anyio
async def test_food_answer_formats_single_and_multiple_with_macros():
    meals = preview_service(None, None, "bge-m3")
    tools = CoachTools(ACTOR, "1 tô phở bò bao nhiêu calo", None, None, None, meals, None, None)
    single = await food_answer(tools, "1 tô phở bò bao nhiêu calo")
    assert single.status == "answered"
    assert single.message == single.message.strip()
    assert single.message.startswith("1 tô phở bò (khoảng 561 g) có 440 kcal")
    assert "g đạm" in single.message and single.message.endswith(".")

    multi = await food_answer(tools, "trứng bao nhiêu kcal")
    assert multi.status == "answered"
    assert "\n" in multi.message
    assert "1 quả" in multi.message and "1 cái" in multi.message
    assert "Trứng gà luộc: 100 g" not in multi.message


# nnkienn: lỗi tham số hoặc món bịa trong log_meal được báo rõ thay vì nuốt im lặng
@pytest.mark.anyio
async def test_run_agent_reports_invalid_tool_args_and_dropped_items():
    meals = preview_service(None, None, "bge-m3")

    # nnkienn: model giả trả lời gọi công cụ một lần rồi trả câu mở
    class OneShotLLM:
        provider = "local"
        model = "fake"

        def __init__(self, reply: ToolReply) -> None:
            self.reply = reply
            self.n = 0

        async def complete_tools(self, messages, tools):
            self.n += 1
            return self.reply if self.n == 1 else ToolReply("Mình xem giúp bạn nha!", ())

    bad_args = OneShotLLM(ToolReply(None, (ToolRequest("c1", "log_meal", "{not-json"),)))
    tools_bad = CoachTools(ACTOR, "hôm nay mình có ăn món lạ", None, None, None, meals, None, None)
    ans_bad = await coach_answer(tools_bad, (), bad_args, None, AsyncMock())
    assert ans_bad.status == "insufficient"
    assert "chưa đọc rõ tên món" in ans_bad.message

    hallucinated = OneShotLLM(
        ToolReply(
            None,
            (
                ToolRequest(
                    "c2",
                    "log_meal",
                    json.dumps(
                        {"items": [{"name": "cơm gà xối mỡ", "quantity": 1, "unit": "đĩa"}]},
                        ensure_ascii=False,
                    ),
                ),
            ),
        )
    )
    tools_drop = CoachTools(ACTOR, "vừa nhấm nháp bánh quy", None, None, None, meals, None, None)
    ans_drop = await coach_answer(tools_drop, (), hallucinated, None, AsyncMock())
    assert ans_drop.status == "insufficient"
    assert "cơm gà xối mỡ" in ans_drop.message


# nnkienn: toàn bộ bộ đo đầu-cuối coach phải đạt 100% không cần DB hay LLM thật
@pytest.mark.anyio
async def test_coach_e2e_suite_passes():
    summary, failures = await evaluate_coach_e2e()
    assert not failures, "\n".join(failures)
    assert summary["n"] >= 20 and summary["passed"] == summary["n"]
