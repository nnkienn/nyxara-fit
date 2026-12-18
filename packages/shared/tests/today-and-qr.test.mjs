import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { standard } from "../src/copy/standard.ts";
import { habitTreeView } from "../src/habit-tree-view.ts";
import { readManagedQr } from "../src/managed-qr.ts";
import { formatExerciseCount, simpleTodayChoices, simpleActivity, todayAction } from "../src/today-action.ts";

// nnkienn: cho Node đọc import tương đối không đuôi .ts trong english.ts
const hooks = registerHooks({
  resolve(name, context, next) {
    return next(context.parentURL?.includes("/packages/shared/src/") && name.startsWith(".") && !name.endsWith(".ts")
      ? name + ".ts" : name, context);
  },
});
const { interfaceCopy } = await import("../src/copy/english.ts");
hooks.deregister();

// nnkienn: trạng thái buổi tập và cta từ backend dẫn đến buổi tập hoặc lịch tuần
test("chooses a workout or the week independently of the meal journal", () => {
  assert.equal(todayAction(standard, { status: "ready", cta: { active: false, destination: "workout", kind: "start" } }).label, "Xem buổi hôm nay");
  assert.equal(todayAction(standard, { status: "no_plan", cta: { active: false, destination: "workout", kind: "create_plan" } }).destination, "workout");
  assert.equal(todayAction(standard, { status: "ready", cta: { active: false, destination: "workout", kind: "start" } }).destination, "workout");
  assert.equal(todayAction(standard, { status: "exercise", cta: { active: true, destination: "workout", kind: "continue" } }).label, standard.dashboard.continueWorkout);
  assert.equal(todayAction(standard, { status: "rest_day", cta: { active: false, destination: "week", kind: "rest_day" } }).destination, "week");
  assert.equal(todayAction(standard, { status: "complete", cta: { active: false, destination: "workout", kind: "done" } }).destination, "workout");
  assert.equal(todayAction(standard, { status: "stopped", cta: { active: false, destination: "workout", kind: "stopped" } }).destination, "workout");
});

// nnkienn: đọc cả mã tiếng Việt và tiếng Anh, bỏ mã sai định dạng hoặc sai đường dẫn
test("reads only well-formed family sign-in QR links", () => {
  const token = "a".repeat(43);
  assert.equal(readManagedQr(`https://fit.example/managed-login#code=${token}`), token);
  assert.equal(readManagedQr(`https://fit.example/en/managed-login#code=${token}`), token);
  assert.equal(readManagedQr(`http://localhost:3000/managed-login#code=${token}`), token);
  assert.equal(readManagedQr(`http://fit.example/managed-login#code=${token}`), undefined);
  assert.equal(readManagedQr(`https://fit.example/register#code=${token}`), undefined);
  assert.equal(readManagedQr("https://fit.example/managed-login#code=123456"), undefined);
});

// nnkienn: hai lối ghi độc lập và dữ liệu gửi dựa trên ActivityOptions của backend
test("offers water and activity without a workout and validates the simple form", () => {
  const options = {
    kinds: [
      { kind: "walking", intensity_required: true, requires_name: false },
      { kind: "other", intensity_required: false, requires_name: true },
    ],
    intensities: ["light", "moderate", "vigorous"],
    minute_presets: [10, 20, 30, 45, 60],
    min_minutes: 1,
    max_minutes: 600,
    max_name_length: 60,
  };
  const choices = simpleTodayChoices(standard, "Cài đặt");
  assert.equal(choices.water, standard.dashboard.waterAdd);
  assert.equal(choices.activity, standard.freeActivity.open);
  assert.equal(simpleActivity(options, "walking", "15", null, "").body, undefined);
  assert.equal(simpleActivity(options, "walking", "601", "light", "").body, undefined);
  assert.equal(simpleActivity(options, "other", "12", null, "  ").body, undefined);
  assert.deepEqual(simpleActivity(options, "other", "12", null, "  Làm vườn ").body,
    { kind: "other", minutes: 12, intensity: null, name: "Làm vườn" });
});

// nnkienn: kiểm tra số ít/số nhiều bài tập, trạng thái nghỉ giữa hiệp và chữ vườn tiếng Anh
test("formats singular/plural exercise counts, rest-between-sets hint, and English garden tasks left", () => {
  const en = interfaceCopy("en").t;
  const enNum = new Intl.NumberFormat("en");
  const viNum = new Intl.NumberFormat("vi");
  assert.equal(formatExerciseCount(en, enNum, 1), "1 exercise");
  assert.equal(formatExerciseCount(en, enNum, 3), "3 exercises");
  assert.equal(formatExerciseCount(standard, viNum, 1), "1 bài");
  assert.equal(
    todayAction(standard, { status: "rest", cta: { active: true, destination: "workout", kind: "continue" } }, true).hint,
    standard.dashboard.workoutInProgress,
  );
  const tree = {
    stage: "seed", stage_index: 0, next_stage: "sprout", stage_progress: 0, stage_order: ["seed", "sprout"],
    watered_days: 0, cycle_number: 1, cycle_waterings: 0, mature_tree_count: 0, waterings_to_next: 1,
    watered_today: false, can_water: false, goals_left: 2, mood: "waiting", story_key: "fit_bag", speaker: "fit",
    goals: {
      water: { done: false, current: 0, remaining: 2000, progress: 0 },
      meals: { done: true, current: 1, progress: 1 },
      workout: { done: false, state: "pending" },
    },
  };
  assert.equal(habitTreeView(en, "en", tree).tasksLeft, "2 tasks left");
  assert.equal(habitTreeView(en, "en", { ...tree, goals_left: 1 }).tasksLeft, "1 task left");
});
