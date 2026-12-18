import assert from "node:assert/strict";
import { test } from "node:test";
import { standard } from "../src/copy/standard.ts";
import { readManagedQr } from "../src/managed-qr.ts";
import { simpleTodayChoices, simpleActivity, todayAction } from "../src/today-action.ts";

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
