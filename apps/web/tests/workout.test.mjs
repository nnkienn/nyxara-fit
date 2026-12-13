import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

// nnkienn: Node đọc import tương đối trong shared như trình đóng gói của web và Expo
const hooks = registerHooks({
  // nnkienn: chỉ nối đuôi với import nội bộ shared
  resolve(name, context, next) {
    return next(context.parentURL?.includes("/packages/shared/src/") && name.startsWith(".") && !name.endsWith(".ts")
      ? name + ".ts" : name, context);
  },
});
const { interfaceCopy } = await import("../../../packages/shared/src/copy/english.ts");
const { loadFields, readLoad, doseText, loadChangeText } = await import("../../../packages/shared/src/plan-edits.ts");
const { recordSetInput, restOptions, advancePrompt, finishQuestion, workoutSummary, setList } =
  await import("../../../packages/shared/src/workout-clock.ts");
hooks.deregister();

const { t } = interfaceCopy("vi");
const number = new Intl.NumberFormat("vi");
const copy = t.workout;
const weight = { sets: 2, rep_min: 6, rep_max: 9, weight_kg: 7.5, weight_step_kg: 0.25 };

// nnkienn: mức ban đầu không tự điền, hai trường tạ luôn đi cùng nhau
test("empty plan, paired weights and rep ranges", () => {
  const blank = loadFields(null);
  assert.deepEqual(Object.values(blank), ["", "", "", "", ""]);
  assert.equal(readLoad(blank), undefined);
  const body = { ...blank, sets: "1", rep_min: "4", rep_max: "20" };
  assert.deepEqual(readLoad(body), { sets: 1, rep_min: 4, rep_max: 20, weight_kg: null, weight_step_kg: null });
  for (const invalid of [{ weight_kg: "5" }, { weight_step_kg: "1" }, { rep_max: "21" },
    { sets: "31" }, { rep_min: "7", rep_max: "6" }, { sets: "1.5" }]) {
    assert.equal(readLoad({ ...body, ...invalid }), undefined);
  }
  assert.deepEqual(readLoad({ ...loadFields(weight), weight_step_kg: "0,25" }), weight);
});

// nnkienn: tạ thực tế có thể khác mức giao, không suy ra số lần hay gửi lại mức đầu
test("first set requires actual reps, log only and later sets omit initial_load", () => {
  assert.equal(recordSetInput("", "", weight), undefined);
  assert.equal(recordSetInput("", "7.5"), undefined);
  assert.equal(recordSetInput("301", ""), undefined);
  assert.equal(recordSetInput("8", "-3"), undefined);
  assert.deepEqual(recordSetInput("6", "5,5", weight), {
    action: "record_set", reps: 6, weight_kg: 5.5, initial_load: weight,
  });
  assert.deepEqual(recordSetInput("9", loadFields(weight).weight_kg), { action: "record_set", reps: 9, weight_kg: 7.5 });
  assert.deepEqual(recordSetInput("", "", null), { action: "record_set" });
});

// nnkienn: nút nghỉ và cảnh báo theo phản hồi máy chủ cả khi tải lại ở bài cuối
test("rest and finish follow primary_action and untrained_count", () => {
  const workout = { status: "rest", exercise_number: 3, exercise_count: 3, untrained_count: 2, remaining_sets: 0 };
  for (const [action, label] of [["resume", copy.resume], ["next", copy.next], ["finish", copy.endExercises]]) {
    const rest = restOptions({ ...workout, primary_action: action }, copy, false, number);
    assert.deepEqual(rest, { action, label, remaining: "Còn 0 hiệp" });
  }
  assert.equal(restOptions({ primary_action: "resume" }, copy, true, number).remaining, undefined);
  assert.match(finishQuestion(workout, copy, number), /2 bài/);
  assert.match(advancePrompt(workout, copy, number, false, "finish").detail, /2 bài/);
  assert.equal(advancePrompt(workout, copy, number, true, "resume"), undefined);
  assert.equal(advancePrompt({ ...workout, exercise_number: 1 }, copy, number, true, "next").title, copy.next);
  assert.equal(advancePrompt({ ...workout, untrained_count: 0 }, copy, number, false, "next"), undefined);
});

// nnkienn: lời đơn giản và quyết định tăng, giữ, giảm, đổi bài không tính lại tải
test("dose, history and weekly changes display assigned weights and decisions", () => {
  assert.equal(doseText(t, number, weight, true), "Tập 2 lượt, mỗi lượt 6–9 lần. Dùng tạ 7,5 kg.");
  assert.equal(setList(t, number, [{ reps: 6, weight_kg: 7.5 }, { reps: 4, weight_kg: null }]), "6 lần × 7,5 kg · 4 lần");
  for (const action of ["increase", "decrease", "hold", "swap"]) {
    const next = { ...weight, weight_kg: action === "increase" ? 8 : 6 };
    const text = loadChangeText(t, number, { previous: weight, decision: { action, next } });
    assert.ok(text.startsWith(copy.decisions[action]));
    if (action === "hold" || action === "swap") assert.doesNotMatch(text, /→/);
    else assert.ok(text.includes("7,5 kg →") && text.endsWith(next.weight_kg + " kg"));
  }
});

// nnkienn: tổng kết tôn trọng buổi không có hiệp, dừng an toàn và thay đổi vườn thực tế
test("completion uses backend highlight, garden, actual schedule and next session only", () => {
  const completion = {
    completed_exercises: 1, completed_sets: 1, week_completed: 2, week_planned: 2,
    highlight: { kind: "beat_previous", name_vi: "Đứng lên", previous_sets: [{ reps: 6 }], sets: [{ reps: 8 }] },
    garden_change: "workout_goal_completed",
    next_session: { day: "2026-12-13", preview: { exercises: [{ name_vi: "Đi bộ" }] } },
  };
  const result = workoutSummary({ status: "complete", completion }, t, "vi");
  assert.equal(result.exercises, "1 bài");
  assert.equal(result.sets, "1");
  assert.match(result.week, /2\/2/);
  assert.match(result.highlight, /Đứng lên.*6 lần → 8 lần/);
  assert.match(result.next, /13\/12.*Đi bộ/);
  assert.equal(result.garden, copy.garden);
  assert.equal(workoutSummary({ status: "stopped", completion }, t, "vi"), undefined);
  const early = workoutSummary({ status: "complete", completion: { ...completion, highlight: { kind: "ended_early" } } }, t, "vi");
  assert.equal(early.highlight, copy.highlights.ended_early);
  const ended = workoutSummary({ status: "ended", completion: { ...completion, completed_sets: 0, completed_exercises: 0,
    garden_change: "none", highlight: { kind: "none" }, next_session: null } }, t, "vi");
  assert.equal(ended.highlight, "");
  assert.equal(ended.garden, "");
  assert.equal(ended.next, copy.noUpcoming);
});
