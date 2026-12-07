import assert from "node:assert/strict";
import { test } from "node:test";
import { standard } from "../src/copy/standard.ts";
import { readManagedQr } from "../src/managed-qr.ts";
import { todayAction } from "../src/today-action.ts";

// nnkienn: trạng thái buổi tập dẫn đến buổi tập hoặc lịch tuần độc lập với nhật ký ăn
test("chooses a workout or the week independently of the meal journal", () => {
  assert.equal(todayAction(standard, "ready").destination, "workout");
  assert.equal(todayAction(standard, "exercise").label, standard.dashboard.continueWorkout);
  assert.equal(todayAction(standard, "rest_day").destination, "week");
  assert.equal(todayAction(standard, "complete").destination, "workout");
  assert.equal(todayAction(standard, "stopped").destination, "workout");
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
