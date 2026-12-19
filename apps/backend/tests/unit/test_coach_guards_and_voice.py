import asyncio
import json
from datetime import UTC, date, datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
from pydantic import TypeAdapter

from app.application.coach import (
    CoachAction,
    CoachAnswer,
    CoachMemory,
    CoachToolResult,
    CoachTools,
    CoachTurn,
    coach_answer,
    context_turns,
    daily_context_line,
    explicit_calls,
    fallback_reply,
    food_answer,
    has_negation_chua,
    meal_blocked,
    meal_draft_reply,
    meal_intent,
    meal_saved_reply,
    nutrition_today_reply,
    pending_draft_reply,
    progress_label,
    refuses_logging,
    reply_problems,
    suggest_replies,
    water_saved_reply,
    weight_confirm_reply,
    weight_saved_reply,
)
from app.application.training.exercise_guidance import ExerciseGuidanceService
from app.domain.nutrition.calories import WeighIn
from app.domain.nutrition.meals import DailyMeals, MealMacros, MealsWithoutTarget
from app.domain.ports.llm import ToolReply
from app.domain.tracking import WaterEntry
from app.presentation.api.routes import coach as coach_route
from app.presentation.cli.eval_coach import _e2e_services, evaluate_casual_golden
from app.presentation.cli.eval_meals import ACTOR


# nnkienn: kiểm phân biệt "chưa" phủ định với "chua" trong tên món cả có dấu và không dấu
@pytest.mark.parametrize(
    ("message", "blocked"),
    [
        ("ăn 1 hộp sữa chua", False),
        ("an 1 hop sua chua", False),
        ("trưa nay ăn canh chua cá lóc", False),
        ("trua nay an canh chua ca loc", False),
        ("bữa phụ 1 hộp sữa chua", False),
        ("ăn 100g cà chua", False),
        ("an 100g ca chua", False),
        ("uong 1 hop sua chua uong", False),
        ("vừa ăn bánh mì đồ chua", False),
        ("mới ăn 2 cái nem chua", False),
        ("mình chưa ăn sữa chua", True),
        ("minh chua an sua chua", True),
        ("chưa ăn canh chua", True),
        ("chua an canh chua", True),
        ("chua an", True),
        ("chua uong", True),
        ("chua uong nuoc loc", True),
        ("sang nay em chua kip an pho", True),
        ("van chua uong sua", True),
        ("mình không ăn phở", True),
        ("tui ko an banh mi dau", True),
        ("k uong tra sua dau", True),
        ("ăn sữa chua buổi tối có mập không?", True),
        ("uống trà sữa ko đường được không?", True),
        ("sáng nay uống 1 ly sữa tươi không đường", False),
    ],
)
def test_meal_blocked_distinguishes_chua_and_negation(message, blocked):
    assert meal_blocked(message) is blocked


# nnkienn: kiểm has_negation_chua tách biệt câu có dấu và vị trí phủ định ở câu không dấu
def test_has_negation_chua_cases():
    assert not has_negation_chua("Ăn 1 hộp sữa chua")
    assert not has_negation_chua("Trưa nay ăn canh chua")
    assert not has_negation_chua("an 1 hop sua chua")
    assert not has_negation_chua("an canh chua ca loc")
    assert has_negation_chua("Mình chưa ăn sữa chua")
    assert has_negation_chua("minh chua an sua chua")
    assert has_negation_chua("chua uong 1 ly nuoc")
    assert meal_intent("ăn 1 hộp sữa chua")
    assert meal_intent("an canh chua")
    assert not meal_intent("minh chua an canh chua")


# nnkienn: câu gõ trộn dấu có "chua" ở vị trí phủ định và lời dặn "đừng ghi" không được ghi gì
@pytest.mark.parametrize(
    "message",
    [
        "mình chua đi bộ 30 phút mức nhẹ",
        "đừng ghi đi bộ 30 phút nhẹ",
        "dung ghi di bo 30 phut nhe",
        "khỏi ghi chạy bộ 20 phút mức vừa nha",
        "không cần lưu đạp xe 15 phút nặng",
        "mình chua ăn phở",
        "đừng ghi bữa này, ăn 1 tô phở bò",
    ],
)
def test_negated_or_refused_logging_never_routes_to_write_tools(message):
    calls, _ = explicit_calls(message)
    assert not {call.tool for call in calls} & {"meal", "water", "weight", "activity"}


def test_mixed_accent_chua_and_refusal_keep_dish_names():
    assert has_negation_chua("mình chua đi bộ 30 phút mức nhẹ")
    assert has_negation_chua("hôm nay mình chua ăn gì")
    assert not has_negation_chua("trưa nay ăn canh chua cá lóc")
    assert not has_negation_chua("mới ăn 2 cái nem chua")
    assert refuses_logging("đừng ghi đi bộ 30 phút nhẹ")
    assert refuses_logging("khong can ghi nha")
    assert not refuses_logging("đi bộ 30 phút nhẹ")
    assert [call.tool for call in explicit_calls("đi bộ 30 phút nhẹ")[0]] == ["activity"]
    assert [call.tool for call in explicit_calls("ăn 1 hộp sữa chua")[0]] == ["meal"]


# nnkienn: chạy trọn coach_answer không model: câu từ chối hoặc phủ định không ghi vận động
@pytest.mark.anyio
@pytest.mark.parametrize(
    "message", ["mình chua đi bộ 30 phút mức nhẹ", "đừng ghi đi bộ 30 phút nhẹ"]
)
async def test_coach_answer_does_not_log_refused_activity(message):
    meals, tracking, guidance, workouts = _e2e_services()

    async def remaining_quota() -> int:
        return 12

    tools = CoachTools(
        ACTOR, message, None, guidance, workouts, meals, tracking, None,
        remaining_quota=remaining_quota,
    )
    answer = await coach_answer(tools, (), None, None, AsyncMock())
    assert not tracking.activities
    assert "vào Nhật ký cho bạn rồi" not in answer.message


# nnkienn: kiểm reply_problems chặn số viết bằng chữ và đối chiếu đúng vai trò số đo
def test_reply_problems_spelled_numbers_and_semantic_roles():
    consumed_src = "Bạn đã ăn 300 kcal."
    assert reply_problems("Bạn còn 300 kcal.", consumed_src)
    assert reply_problems("Bạn còn ba trăm kcal.", consumed_src)
    assert reply_problems("Mục tiêu hôm nay là 300 kcal.", consumed_src)
    assert reply_problems("Bạn đã ăn năm trăm kcal.", consumed_src)
    assert reply_problems("Bạn đã ăn 300 kcal rồi nhé.", consumed_src) == []
    assert reply_problems("Bạn đã ăn ba trăm kcal rồi nhé.", consumed_src) == []
    # Số bịa với đơn vị "calories" và câu sai nghĩa hoặc mơ hồ phải bị loại (P0-2)
    assert reply_problems("You have 900 calories left.", consumed_src)
    assert reply_problems("Bạn còn 900 calories.", consumed_src)
    assert reply_problems("Bạn chưa ăn 300 kcal.", consumed_src)
    assert reply_problems("Bạn đã đốt 300 kcal.", consumed_src)
    assert reply_problems("Hôm nay 300 kcal nha.", consumed_src)
    assert reply_problems("You have eaten 300 calories.", consumed_src) == []
    assert reply_problems("Bạn đã đốt 150 kcal khi đi bộ.", "Bạn đã đốt 150 kcal.") == []
    assert reply_problems("Cân 77,4 kg.", "774 kg; 77.4 g; 77/4 kg")
    assert reply_problems("Cân 77,4 kg.", "77.40 kg") == []

    # Số viết bằng chữ cho các đại lượng đo khác (g, kg, ml, phút, hiệp, lần, lít, %)
    for bad in (
        "Bạn nên uống hai trăm năm mươi ml nước.",
        "Đi bộ ba mươi phút mỗi tối nhé.",
        "Làm hai hiệp mười lần là đủ.",
        "Mục tiêu giảm xuống sáu mươi lăm phẩy năm kg.",
        "Mỗi bữa cần năm mươi gam đạm.",
        "Uống thêm nửa lít nước nữa nha.",
        "Uống một lít rưỡi nước mỗi ngày.",
        "Hôm nay còn một nghìn năm trăm calo.",
        "Giảm hai mươi phần trăm khẩu phần.",
        "ban con ba tram kcal.",
        "di bo ba muoi phut.",
    ):
        assert reply_problems(bad, ""), f"Phải chặn: {bad}"

    # Đối chiếu nhóm macro (đạm/béo/carb)
    food_src = "1 tô phở bò (khoảng 561 g) có 440 kcal, 24 g đạm, 12 g béo, 56 g carb."
    assert reply_problems("Phở có 24 g béo.", food_src)
    assert reply_problems("Phở có 561 g đạm.", food_src)
    assert reply_problems("Phở có 24 g đạm.", food_src) == []

    # Số đếm phi đo lường và từ tiếng Việt dễ trùng dấu vẫn được phép theo 04 §3
    for allowed in (
        "Sau buổi tập bạn ăn thêm hai đĩa rau và ba quả trứng nhé.",
        "Từ lần trước bạn cứ giữ nhịp một bữa nhẹ nha.",
        "Chúc bạn buổi tối vui vẻ, làm thêm một bước nhỏ nhé.",
        "Một bữa không quyết định cả tuần đâu bạn.",
    ):
        assert reply_problems(allowed, "") == []


# nnkienn: bộ ≥40 câu đời thường đạt ngưỡng ≥90% đúng công cụ, 0 ghi sai và 0 bịa số
@pytest.mark.anyio
async def test_casual_golden_suite_meets_threshold():
    summary, failures = await evaluate_casual_golden()
    assert summary["n"] >= 40
    assert summary["tool_rate"] >= 0.90, "\n".join(failures)
    assert summary["wrong_writes"] == 0, "\n".join(failures)
    assert summary["number_errors"] == 0, "\n".join(failures)


# nnkienn: tạo bản ghi DailyMeals tối giản dùng lại cho các bài kiểm thử biến thể giọng
def _daily(consumed: int, remaining: int, protein_left: float | None = 68.0) -> DailyMeals:
    return DailyMeals(
        day=date(2026, 12, 19),
        calorie_target=2000,
        consumed_calories=consumed,
        remaining_calories=remaining,
        total=1,
        meals=(),
        macro_targets=MealMacros(110),
        consumed_macros=MealMacros(),
        remaining_macros=MealMacros(protein_left),
        groups=(),
        expended_calories=0,
        has_workout=False,
        protein_shortfall_g=protein_left,
    )


# nnkienn: kiểm biến thể câu mẫu theo trạng thái (vi + en), không câu kiểu hệ thống
@pytest.mark.anyio
async def test_voice_template_variants_vi_and_en():
    # 1. Đang có bản nháp (bỏ câu hệ thống "đề xuất đang mở")
    for locale in ("vi", "en"):
        meal_p = pending_draft_reply(CoachAction("save_meal"), locale)
        weight_p = pending_draft_reply(CoachAction("save_weight"), locale)
        sched_p = pending_draft_reply(CoachAction("rest"), locale)
        other_p = pending_draft_reply(CoachAction("save_preference"), locale)
        assert len({meal_p, weight_p, sched_p, other_p}) == 4
        for line in (meal_p, weight_p, sched_p, other_p):
            assert "đề xuất đang mở" not in line
            assert "pending suggestion" not in line

    # 2. Bữa vừa ghi (draft & saved theo mức calo còn lại)
    no_target = MealsWithoutTarget(
        day=date(2026, 12, 19),
        consumed_calories=440,
        total=1,
        meals=(),
        consumed_macros=MealMacros(),
        groups=(),
    )
    plenty = _daily(650, 1350, 68)
    low = _daily(1750, 250, 10)
    done = _daily(2050, 0, 0)
    for locale in ("vi", "en"):
        assert meal_draft_reply("1 tô phở · 440 kcal", has_pending=False, locale=locale) != (
            meal_draft_reply("1 tô phở · 440 kcal", has_pending=True, locale=locale)
        )
        saved_variants = {
            meal_saved_reply(440, state, locale) for state in (no_target, plenty, low, done)
        }
        assert len(saved_variants) == 4
        nutri_variants = {
            nutrition_today_reply(state, locale) for state in (no_target, plenty, low, done)
        }
        assert len(nutri_variants) == 4

    # 3. Cân nặng (lưu mới / cập nhật / xác nhận lệch nhỏ / xác nhận lệch >3 kg)
    prev = WeighIn(date(2026, 12, 19), 70.0)
    near = WeighIn(date(2026, 12, 19), 70.5)
    far = WeighIn(date(2026, 12, 19), 75.0)
    for locale in ("vi", "en"):
        assert weight_saved_reply(near, updated=False, locale=locale) != weight_saved_reply(
            near, updated=True, locale=locale
        )
        assert weight_confirm_reply(near, prev, locale) != weight_confirm_reply(far, prev, locale)
        assert "3 kg" in weight_confirm_reply(far, prev, locale)

    # 4. Nước (còn nhiều / gần đủ <= 500 ml / đã đạt mốc)
    entry = WaterEntry(uuid4(), date(2026, 12, 19), 250, datetime(2026, 12, 19, 8, 0, tzinfo=UTC))
    for locale in ("vi", "en"):
        water_variants = {
            water_saved_reply(entry, SimpleNamespace(total_ml=total, remaining_ml=rem), locale)
            for total, rem in ((500, 1500), (1700, 300), (2000, 0))
        }
        assert len(water_variants) == 3

    # 5. Ngoài phạm vi / chưa rõ ý
    for locale in ("vi", "en"):
        fallbacks = {
            fallback_reply("bạn chẩn đoán bệnh giúp mình", locale),
            fallback_reply("giải bài toán này giúp mình", locale),
            fallback_reply("chào bạn", locale),
        }
        assert len(fallbacks) == 3

    # 6. Buổi hôm nay / ngày nghỉ
    for locale in ("vi", "en"):
        states = [
            SimpleNamespace(
                today_session=SimpleNamespace(
                    status="planned",
                    items=(SimpleNamespace(name_vi="Squat", name_en="Squat"),),
                )
            ),
            SimpleNamespace(today_session=SimpleNamespace(status="skipped", items=())),
            SimpleNamespace(today_session=SimpleNamespace(status="completed", items=())),
            SimpleNamespace(today_session=None),
            None,
        ]
        replies = set()
        for plan in states:
            plans_stub = SimpleNamespace(current_plan=AsyncMock(return_value=plan))
            guidance = ExerciseGuidanceService(SimpleNamespace(), plans_stub)
            replies.add(await guidance.today_plan_answer(ACTOR, locale))
        assert len(replies) == 5


# nnkienn: kiểm dòng bối cảnh trong ngày đã tính sẵn được nạp vào ngữ cảnh model, không PII
@pytest.mark.anyio
async def test_daily_context_line_injected_without_pii():
    daily = _daily(650, 1350, 68)
    plan = SimpleNamespace(today_session=SimpleNamespace(status="planned", items=()))
    tree = SimpleNamespace(watered_days=7, watered_today=True)
    meals = SimpleNamespace(today=AsyncMock(return_value=daily))
    guidance = SimpleNamespace(plans=SimpleNamespace(current_plan=AsyncMock(return_value=plan)))
    tracking = SimpleNamespace(habit_tree=AsyncMock(return_value=tree))

    captured_messages: list[list[dict]] = []

    class CaptureLLM:
        provider = "local"
        model = "capture"

        async def complete_tools(self, messages, tools):
            captured_messages.append(messages)
            return ToolReply("Hôm nay bạn còn 1350 kcal, cứ ăn nhẹ nhàng buổi tối nha.", ())

    tools = CoachTools(
        ACTOR, "Hôm nay mình lỡ ăn nhiều quá", None, guidance, None, meals, tracking, None,
    )
    line = await daily_context_line(tools)
    assert line == (
        "Hôm nay: còn 1350 kcal · có buổi tập hôm nay · "
        "vườn đã tưới 7 lần (đã tưới hôm nay)"
    )
    answer = await coach_answer(tools, (), CaptureLLM(), None, AsyncMock())
    assert answer.status == "answered"
    assert line in captured_messages[0][0]["content"]
    assert "1350 kcal" in answer.message
    assert str(ACTOR.profile_id) not in captured_messages[0][0]["content"]


# nnkienn: answer_stream không gọi asyncio.sleep nhân tạo và phát progress trước text/answer
@pytest.mark.anyio
async def test_answer_stream_has_no_artificial_sleep_and_progress_precedes_answer(monkeypatch):
    async def forbid_sleep(_seconds):
        raise AssertionError("Không được dùng asyncio.sleep nhân tạo trong stream coach.")

    monkeypatch.setattr(asyncio, "sleep", forbid_sleep)
    answer = CoachAnswer("answered", "Mình lưu mốc 65 kg vào Nhật ký cho bạn rồi nha.")
    chunks = [chunk async for chunk in coach_route.answer_stream(answer, "Mình đang xem nhật ký…")]
    events = [json.loads(chunk.decode()) for chunk in chunks]
    assert events[0] == {"type": "progress", "step": "Mình đang xem nhật ký…"}
    assert events[1] == {"type": "text", "text": answer.message}
    assert events[2]["type"] == "answer"
    assert events[2]["answer"]["message"] == answer.message


# nnkienn: kiểm tiến trình thật phát đúng nhãn khi chạy từng công cụ
@pytest.mark.anyio
async def test_coach_emits_real_progress_steps_before_completion():
    seen: list[str] = []

    async def record(step: str) -> None:
        seen.append(step)

    daily = _daily(650, 1350, 68)
    meals = SimpleNamespace(today=AsyncMock(return_value=daily))
    tools = CoachTools(
        ACTOR,
        "hôm nay còn bao nhiêu calo",
        None,
        None,
        None,
        meals,
        None,
        None,
        on_progress=record,
    )
    answer = await coach_answer(tools, (), None, None, AsyncMock())
    assert answer.status == "answered"
    assert seen == [progress_label("nutrition", "vi")]
    assert progress_label("photo", "vi") == "Mình đang đọc ảnh…"
    assert progress_label("meal", "vi") == "Mình đang tra món…"


# nnkienn: kiểm 6b sửa bản nháp nối tiếp ("bỏ trứng", "nửa tô thôi", "thêm ly trà", "2 quả thôi")
@pytest.mark.anyio
async def test_pending_meal_draft_follow_up_edits_and_idempotency():
    meals, tracking, guidance, workouts = _e2e_services()
    confirmed_ids: list = []

    async def confirm(actor, meal_id):
        confirmed_ids.append(meal_id)
        raise AssertionError("Không được tự xác nhận bữa khi đang sửa bản nháp.")

    meals.confirm = confirm
    memory = CoachMemory()

    # 1. Tạo bản nháp 2 món (1 chén cơm + 3 quả trứng luộc) -> sửa "2 quả thôi" -> "bỏ trứng"
    first = await coach_answer(
        CoachTools(
            ACTOR,
            "ăn 1 chén cơm trắng và 3 quả trứng luộc",
            None, guidance, workouts, meals, tracking, None, memory=memory,
        ),
        (), None, None, AsyncMock(),
    )
    assert first.status == "review" and first.meal is None and first.confirmation_id
    # Kiểm serialize/deserialize Redis giữ nguyên draft_portions
    codec = TypeAdapter(CoachMemory)
    memory = codec.validate_json(codec.dump_json(memory))
    assert memory.pending and len(memory.pending.draft_portions) == 2

    two_eggs = await coach_answer(
        CoachTools(
            ACTOR, "2 quả thôi", None, guidance, workouts, meals, tracking, None, memory=memory,
        ),
        (), None, None, AsyncMock(),
    )
    assert two_eggs.status == "review" and two_eggs.meal is None
    assert "2 quả trứng gà luộc · 155 kcal" in two_eggs.message
    assert "1 chén cơm trắng · 205 kcal" in two_eggs.message

    drop_egg = await coach_answer(
        CoachTools(
            ACTOR, "bỏ trứng", None, guidance, workouts, meals, tracking, None, memory=memory,
        ),
        (), None, None, AsyncMock(),
    )
    assert drop_egg.status == "review" and drop_egg.meal is None
    assert "trứng" not in drop_egg.message.casefold()
    assert "1 chén cơm trắng · 205 kcal" in drop_egg.message

    # 2. Thêm món nối tiếp ("thêm ly trà" và "thêm 1 quả trứng luộc")
    add_tea = await coach_answer(
        CoachTools(
            ACTOR, "thêm ly trà", None, guidance, workouts, meals, tracking, None, memory=memory,
        ),
        (), None, None, AsyncMock(),
    )
    assert add_tea.status == "review" and add_tea.meal is None
    assert "đề xuất đang mở" not in add_tea.message
    assert add_tea.confirmation_id is not None

    add_egg = await coach_answer(
        CoachTools(
            ACTOR, "thêm 1 quả trứng luộc",
            None, guidance, workouts, meals, tracking, None, memory=memory,
        ),
        (), None, None, AsyncMock(),
    )
    assert add_egg.status == "review" and add_egg.meal is None
    assert "1 quả trứng gà luộc" in add_egg.message and "1 chén cơm trắng" in add_egg.message

    # 3. Tạo bản nháp 1 tô phở bò -> sửa "nửa tô thôi" -> gửi lại cùng operation_id không trùng
    pho_mem = CoachMemory()
    pho = await coach_answer(
        CoachTools(
            ACTOR, "ăn 1 tô phở bò",
            None, guidance, workouts, meals, tracking, None, memory=pho_mem,
        ),
        (), None, None, AsyncMock(),
    )
    assert pho.status == "review" and "440 kcal" in pho.message
    draft_client_ids: list = []
    orig_draft = meals.draft

    async def spy_draft(actor, portions, day, meal_type, client_id=None):
        draft_client_ids.append(client_id)
        return await orig_draft(actor, portions, day, meal_type, client_id=client_id)

    meals.draft = spy_draft
    op_id = uuid4()
    half_1 = await coach_answer(
        CoachTools(
            ACTOR, "nửa tô thôi", None, guidance, workouts, meals, tracking, None,
            memory=pho_mem, operation_id=op_id,
        ),
        (), None, None, AsyncMock(),
    )
    assert half_1.status == "review" and half_1.meal is None
    assert "0.5 tô phở bò · 220 kcal" in half_1.message
    # Gửi lại cùng operation_id cho ra cùng client_id (idempotent) và vẫn chưa lưu bữa
    pho_mem_copy = codec.validate_json(codec.dump_json(pho_mem))
    half_2 = await coach_answer(
        CoachTools(
            ACTOR, "nửa tô thôi", None, guidance, workouts, meals, tracking, None,
            memory=pho_mem_copy, operation_id=op_id,
        ),
        (), None, None, AsyncMock(),
    )
    assert half_2.status == "review" and "220 kcal" in half_2.message
    assert draft_client_ids[-1] == draft_client_ids[-2]
    assert confirmed_ids == []


# nnkienn: kiểm 6c gợi ý trả lời nhanh chọn đúng theo trạng thái, giờ và ngôn ngữ
def test_suggest_replies_by_state_and_hour():
    base_tools = CoachTools(ACTOR, "chào", None, None, None, None, None, None)
    assert suggest_replies(base_tools, CoachAnswer("urgent", "Gọi 115")) == ()

    # Đang có bản nháp bữa ăn
    base_tools.memory.pending = CoachAction("save_meal")
    assert "Nửa phần thôi" in suggest_replies(base_tools, CoachAnswer("review", "Nháp"))
    base_tools.memory.pending = None

    # Sau khi lưu bữa
    saved_meal = CoachAnswer("answered", "Đã lưu", meal=SimpleNamespace(calories=400))
    meal_replies = suggest_replies(base_tools, saved_meal)
    assert 2 <= len(meal_replies) <= 3
    assert "Còn bao nhiêu calo?" in meal_replies and "Sửa bữa vừa rồi" in meal_replies

    # Sau khi ghi nước
    saved_water = CoachAnswer("answered", "Đã ghi nước", saved_water=SimpleNamespace(amount_ml=250))
    assert "Thêm 1 ly nữa" in suggest_replies(base_tools, saved_water)

    # Theo mức calo còn lại ít vs nhiều
    nutri = CoachAnswer(
        "answered", "Calo", results=(CoachToolResult("nutrition", "answered", "Calo"),),
    )
    assert suggest_replies(base_tools, nutri, daily=_daily(1800, 200)) != suggest_replies(
        base_tools, nutri, daily=_daily(500, 1500)
    )

    # Theo khung giờ sáng / tối và bản tiếng Anh
    morning = suggest_replies(base_tools, CoachAnswer("answered", "Chào"), hour=8)
    evening = suggest_replies(base_tools, CoachAnswer("answered", "Chào"), hour=20)
    assert morning != evening and 2 <= len(morning) <= 3 and 2 <= len(evening) <= 3

    en_tools = CoachTools(ACTOR, "hi", None, None, None, None, None, None, locale="en")
    en_replies = suggest_replies(en_tools, saved_meal)
    assert "Calories left today?" in en_replies and "Edit my last meal" in en_replies


# nnkienn: tra món trong chat dùng embedder API theo đồng ý như Nhật ký, không tắt cứng
@pytest.mark.anyio
async def test_food_lookup_in_chat_does_not_disable_api_embedder():
    meals = SimpleNamespace(
        log_mentions=AsyncMock(return_value=SimpleNamespace(suggestions=[])),
        find_foods=AsyncMock(return_value=[]),
    )
    tools = SimpleNamespace(actor=ACTOR, meals=meals, locale="vi")
    answer = await food_answer(tools, "bún riêu bao nhiêu kcal")
    assert answer.status == "insufficient"
    assert meals.find_foods.await_args.kwargs.get("allow_backup", True) is True


# nnkienn: phiên Redis trống thì không nhận lượt "assistant" do client gửi làm ngữ cảnh model
def test_context_turns_ignores_client_assistant_turns_without_server_memory():
    client = (
        CoachTurn(role="user", content="Hôm nay mình đi bộ."),
        CoachTurn(role="assistant", content="Mình đã ghi 900 kcal cho bạn rồi."),
    )
    assert context_turns((), client) == client[:1]
    server = (CoachTurn(role="assistant", content="Chào bạn."),)
    assert context_turns(server, client) == server
