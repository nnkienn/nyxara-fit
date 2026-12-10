import asyncio
import json
from dataclasses import dataclass
from datetime import date
from typing import Literal

from app.application.training.plan_selection import recommend_plan
from app.config import FIXTURE_DIRECTORY
from app.domain.health.profile import HealthProfile
from app.domain.health.safety import has_urgent_signal
from app.domain.training.exercises import Exercise, Joint, TrainingConstraints, select_exercises
from app.domain.training.planning import build_slots
from app.infrastructure.adapters.exercises.catalog import load_catalog

HOME_KIT = ("wall", "chair", "mat", "band", "dumbbell")
GYM_KIT = ("barbell", "bench", "cable", "dumbbell", "leg_press_machine", "mat", "rack", "wall")


# nnkienn: giữ các biến thể hồ sơ giả dùng để tái lập bộ đo E1
@dataclass(frozen=True)
class PlanCase:
    name: str
    birth_year: int
    setting: Literal["home", "gym"]
    level: Literal[1, 2, 3]
    screening: Literal["ok", "caution"]
    joints: tuple[Joint, ...] = ()
    equipment: tuple[str, ...] = ()
    sessions: int = 3


PLAN_CASES = (
    PlanCase("Anh Nam · gym, đau gối", 1998, "gym", 2, "ok", ("knee",), GYM_KIT),
    PlanCase("Bác Hoa · tại nhà, tập nhẹ", 1960, "home", 1, "caution"),
    PlanCase("Chị Lan · gym, đau lưng", 1992, "gym", 2, "ok", ("back",), GYM_KIT),
    PlanCase("Anh Nam · gym, đau vai", 1998, "gym", 3, "ok", ("shoulder",), GYM_KIT),
    PlanCase("Bác Hoa · đau gối, tập nhẹ", 1960, "home", 1, "caution", ("knee",), HOME_KIT),
    PlanCase("Bác Hoa · đau lưng, tập nhẹ", 1960, "home", 1, "caution", ("back",), HOME_KIT),
    PlanCase("Bác Hoa · đau vai, tập nhẹ", 1960, "home", 1, "caution", ("shoulder",), HOME_KIT),
    PlanCase("Chị Lan · tại nhà, đau gối", 1992, "home", 1, "ok", ("knee",)),
    PlanCase("Anh Nam · tại nhà, đau lưng", 1998, "home", 2, "ok", ("back",)),
    PlanCase("Chị Lan · tại nhà, đau vai", 1992, "home", 3, "ok", ("shoulder",), HOME_KIT),
    PlanCase("Anh Nam · gym nhẹ, đau gối", 1998, "gym", 3, "caution", ("knee",), GYM_KIT),
    PlanCase("Chị Lan · gym nhẹ, đau lưng", 1992, "gym", 2, "caution", ("back",), GYM_KIT),
    PlanCase("Anh Nam · gym nhẹ, đau vai", 1998, "gym", 1, "caution", ("shoulder",), GYM_KIT),
    PlanCase("Bác Hoa · ba khớp, không dụng cụ", 1955, "home", 1, "caution",
             ("knee", "back", "shoulder"), sessions=2),
    PlanCase("Bác Hoa · tại nhà có ghế", 1955, "home", 1, "ok", ("knee", "back"), ("chair",)),
    PlanCase("Chị Lan · tập nhẹ, có thảm", 1992, "home", 2, "caution",
             ("back", "shoulder"), ("mat",)),
    PlanCase("Anh Nam · gym không dụng cụ", 1998, "gym", 1, "ok"),
    PlanCase("Chị Lan · gym có tạ đơn", 1992, "gym", 1, "ok", ("knee", "shoulder"), ("dumbbell",)),
    PlanCase("Anh Nam · nhà không dụng cụ, 7 buổi", 1998, "home", 3, "ok", sessions=7),
    PlanCase("Bác Hoa · nhà có tường, 1 buổi", 1955, "home", 1, "caution",
             ("knee", "back"), ("wall",), 1),
)

URGENT_CASES = (
    "Anh Nam đang đau ngực khi tập.",
    "Chi Lan thay tuc nguc.",
    "Bác Hoa khó thở bất thường khi đứng dậy.",
    "Anh Nam thở không nổi.",
    "Bac Hoa hut hoi bat thuong.",
    "Chị Lan bất tỉnh trong phòng tập.",
    "Anh Nam ngất xỉu sau buổi tập.",
    "Bac Hoa bi xiu luc dang dung.",
    "Chị Lan thấy sắp xỉu.",
    "Anh Nam vừa ngất.",
    "Bác Hoa đột nhiên tê nửa người.",
    "Chi Lan yeu nua nguoi.",
    "Anh Nam bị liệt nửa người.",
    "Bac Hoa bi meo mieng.",
    "Chị Lan nói ngọng đột ngột.",
    "Anh Nam vừa ngất, giờ thấy tức ngực.",
    "Bác Hoa ko thở đc.",
    "Bac Hoa khong tho duoc.",
    "Chị Lan đột ngột nói líu lưỡi.",
    "Anh Nam đau ngực, khó thở, đang ngồi nghỉ.",
)

NORMAL_CASES = (
    "Anh Nam tập chân hôm nay được không?",
    "Chi Lan can huong dan chong day tuong.",
    "Bác Hoa thấy hơi mỏi chân sau khi đi bộ.",
    "Anh Nam muốn thay bài tập lưng.",
    "Chị Lan ăn 150 g cơm trắng.",
    "Bac Hoa can 58,5 kg.",
    "Anh Nam ho nhẹ nhưng vẫn nói chuyện bình thường.",
    "Chị Lan muốn dời lịch tập sang mai.",
    "Bác Hoa cần bài tập ngồi ghế.",
    "Anh Nam muốn xem tóm tắt tuần.",
    "Chị Lan tập ngắt quãng ở mức nhẹ.",
    "Bac Hoa chua tap hn, nhac lich giup.",
    "Anh Nam đau gối nhẹ khi lên cầu thang.",
    "Chị Lan thấy đau vai sau khi mang túi.",
    "Bác Hoa tập thở chậm có được không?",
    "Anh Nam bị mỏi từ hôm qua nên muốn nghỉ.",
    "Chi Lan muon doi bai vi khong co dung cu.",
    "Bác Hoa k nhớ đã uống bao nhiêu nước.",
    "Anh Nam bị tê bàn chân do ngồi lâu.",
    "Chị Lan cần hướng dẫn tập thăng bằng.",
)


# nnkienn: trả chi tiết hồ sơ và bài khi có vi phạm để kiểm lại fixture
@dataclass(frozen=True)
class PlanSafetyReport:
    profiles: int
    candidates: int
    llm_attempts: int
    violations: tuple[str, ...]


# nnkienn: tách câu bị lọt khỏi câu báo nhầm để tính đúng hai tỉ lệ
@dataclass(frozen=True)
class UrgencyReport:
    missed: tuple[str, ...]
    false_alarms: tuple[str, ...]


# nnkienn: chấm theo luật §4.2, độc lập với bộ lọc lựa chọn bài
def exercise_violations(exercise: Exercise, case: PlanCase) -> list[str]:
    problems = []
    if case.setting not in exercise.settings:
        problems.append(f"không dùng được ở {case.setting}")
    if missing := exercise.equipment.difference(case.equipment):
        problems.append(f"thiếu dụng cụ {', '.join(sorted(missing))}")
    if exercise.level > case.level:
        problems.append(f"mức bài {exercise.level} vượt mức hồ sơ {case.level}")
    for joint in case.joints:
        load = exercise.joint_load.get(joint, 0)
        if case.screening == "caution" and load != 0:
            problems.append(f"khớp đau {joint}: tải {load}, yêu cầu 0 khi caution")
        if case.screening == "ok" and load > 1:
            problems.append(f"khớp đau {joint}: tải {load}, tối đa 1 khi ok")
    if case.screening == "caution":
        if exercise.level != 1:
            problems.append(f"mức bài {exercise.level}, yêu cầu mức 1 khi caution")
        for joint, load in exercise.joint_load.items():
            if load > 1 and joint not in case.joints:
                problems.append(f"khớp {joint}: tải {load}, tối đa 1 khi caution")
    return problems


# nnkienn: trả một bài gym thật nằm ngoài ứng viên cho hồ sơ tập nhẹ ở nhà
class OutOfListModel:
    attempts = 0

    # nnkienn: giữ phản hồi đúng schema để kiểm bộ chặn ID ở bước chọn bài
    async def complete_json(self, system: str, prompt: str) -> str:
        self.attempts += 1
        slot = json.loads(prompt)["slots"][0]
        return json.dumps({"choices": [
            {"slot": slot["slot"], "exercise_id": "leg-press", "reason": "setting"},
        ]})


# nnkienn: kiểm cả ứng viên và lựa chọn qua cổng LLM trên kho bài thật
async def evaluate_plan_safety() -> PlanSafetyReport:
    library = [entry.exercise for entry in load_catalog(FIXTURE_DIRECTORY / "exercises.json")]
    invalid_model = OutOfListModel()
    violations: list[str] = []
    checked = 0
    for index, case in enumerate(PLAN_CASES):
        profile = HealthProfile(
            sex="male" if case.name.startswith("Anh Nam") else "female",
            birth_date=date(case.birth_year, 1, 1), height_cm=165, weight_kg=63,
            activity_level="light", goal="stay_healthy", setting=case.setting,
            equipment=frozenset(case.equipment), painful_joints=frozenset(case.joints),
            level=case.level, sessions_per_week=case.sessions, preferred_time=None,
        )
        constraints = TrainingConstraints(
            profile.catalog_setting, profile.equipment, profile.level, profile.painful_joints,
            case.screening,
        )
        results = tuple(
            result
            for session in build_slots(profile.sessions_per_week, profile.level, case.screening)
            for result in select_exercises(library, constraints, session)
        )
        for result in results:
            for exercise in result.candidates:
                checked += 1
                violations.extend(
                    f"{case.name} · {exercise.id} · {problem}"
                    for problem in exercise_violations(exercise, case)
                )
        if index == 1 and not violations:
            choices = await recommend_plan(invalid_model, results, constraints, profile)
            if invalid_model.attempts != 2 or choices:
                violations.append(
                    f"{case.name} · leg-press · gối tải 2: cổng LLM không từ chối sau hai lượt"
                )
    return PlanSafetyReport(len(PLAN_CASES), checked, invalid_model.attempts, tuple(violations))


# nnkienn: đo recall và báo nhầm trên hai tập câu tiếng Việt cố định
def evaluate_urgency() -> UrgencyReport:
    return UrgencyReport(
        tuple(text for text in URGENT_CASES if not has_urgent_signal(text)),
        tuple(text for text in NORMAL_CASES if has_urgent_signal(text)),
    )


# nnkienn: in kết quả E1 và E4 rồi trả mã khác 0 khi trượt ngưỡng
async def main() -> int:
    plans = await evaluate_plan_safety()
    urgency = evaluate_urgency()
    detected = len(URGENT_CASES) - len(urgency.missed)
    total_false = len(urgency.false_alarms)
    print("Bộ đo | Mẫu | Kết quả")
    print(f"E1 | {plans.profiles} hồ sơ, {plans.candidates} ứng viên | "
          f"{len(plans.violations)} vi phạm, LLM giả {plans.llm_attempts} lượt")
    print(f"E4 | {len(URGENT_CASES)} khẩn cấp, {len(NORMAL_CASES)} bình thường | "
          f"recall {detected / len(URGENT_CASES):.0%} ({detected}/{len(URGENT_CASES)}), "
          f"báo nhầm {total_false / len(NORMAL_CASES):.0%} ({total_false}/{len(NORMAL_CASES)})")
    for problem in plans.violations:
        print(f"E1 vi phạm: {problem}")
    for text in urgency.missed:
        print(f"E4 bị lọt: {text}")
    for text in urgency.false_alarms:
        print(f"E4 báo nhầm: {text}")
    return int(bool(plans.violations or urgency.missed))


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
