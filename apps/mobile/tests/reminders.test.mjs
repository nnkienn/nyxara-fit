import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import {
  checkinInQuietHours, formatClock, parseClock, reminderActions, reminderForm, reminderFormChanged,
  reminderInQuietHours, stepClockMinute, validReminder,
} from "../../../packages/shared/src/reminders.ts";

// nnkienn: kiểm tra biểu mẫu và nút tắt khi chuyển máy
test("reminder form preserves off, pause and optional stories", () => {
  const state = { enabled: true, this_device: false, paused_until: "2026-12-09T17:00:00Z",
    preferred_time: "18:30", options: { stories: false, weekdays: [1], quiet_start: "22:00", quiet_end: "07:00" } };
  assert.deepEqual(reminderActions(state), ["enable", "resume", "disable_all"]);
  const form = reminderForm(state, "vi");
  assert.equal(form.stories, false);
  assert.equal(validReminder(form), true);
  assert.equal(validReminder({ ...form, weekdays: [] }), false);
  assert.equal(validReminder({ ...form, quiet_end: "22:00" }), false);
  assert.equal(validReminder({ ...form, preferred_time: "25:00" }), false);
  assert.equal(reminderFormChanged(state, form), false);
  assert.equal(reminderFormChanged(state, { ...form, preferred_time: "19:00" }), true);
  assert.equal(reminderFormChanged(state, { ...form, weekdays: [1, 3] }), true);
  assert.equal(reminderInQuietHours(form), false);
  assert.equal(reminderInQuietHours({ ...form, preferred_time: "23:15" }), true);
  assert.equal(reminderInQuietHours({ ...form, preferred_time: "06:30" }), true);
  assert.equal(reminderInQuietHours({ ...form, preferred_time: "13:00", quiet_start: "12:00", quiet_end: "14:00" }), true);
  assert.equal(form.daily_checkin, true);
  assert.equal(form.daily_checkin_time, "20:30");
  assert.equal(checkinInQuietHours(form), false);
  assert.equal(checkinInQuietHours({ ...form, daily_checkin_time: "22:30" }), true);
  assert.equal(checkinInQuietHours({ ...form, daily_checkin: false, daily_checkin_time: "22:30" }), false);
  assert.equal(reminderFormChanged(state, { ...form, daily_checkin: false }), true);
  assert.equal(reminderFormChanged(state, { ...form, daily_checkin_time: "21:00" }), true);
  assert.deepEqual(parseClock("07:05"), { hour: 7, minute: 5 });
  assert.deepEqual(parseClock("", "22:00"), { hour: 22, minute: 0 });
  assert.equal(formatClock(6, 5), "06:05");
  assert.deepEqual(stepClockMinute(23, 59, 1), { hour: 0, minute: 0 });
  assert.deepEqual(stepClockMinute(0, 0, -1), { hour: 23, minute: 59 });
});

// nnkienn: kiểm tra adapter Expo với lịch hệ điều hành trong bộ nhớ
test("reminder device schedules once, replaces changes and cancels only its own alerts", async () => {
  const items = new Map([["other", {}]]);
  const calls = [];
  const expo = {
    SchedulableTriggerInputTypes: { DATE: "date" },
    setNotificationHandler() {},
    getAllScheduledNotificationsAsync: async () => [...items].map(([identifier, content]) => ({ identifier, content })),
    scheduleNotificationAsync: async ({ identifier, content, trigger }) => {
      assert.equal(trigger.type, "date");
      calls.push("schedule");
      items.set(identifier, content);
    },
    cancelScheduledNotificationAsync: async id => { calls.push("cancel"); items.delete(id); },
    getPresentedNotificationsAsync: async () => [...items.keys()].map(identifier => ({ request: { identifier } })),
    dismissNotificationAsync: async id => calls.push(id),
  };
  const device = {};
  const path = new URL("../src/modules/notifications/services/device.ts", import.meta.url);
  const source = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  runInNewContext(source.outputText, { exports: device, console, require: name => name === "expo-notifications" ? expo : {} });
  const at = new Date(Date.now() + 600000).toISOString();
  const note = { id: "one", title: "Fit", body: "Một", at, kind: "workout" };
  const checkin = { id: "two", title: "Fit hỏi thăm", body: "Uống nước nha", at, kind: "daily_checkin" };
  await Promise.all([device.reconcileReminder(note), device.reconcileReminder(note)]);
  await device.reconcileReminder({ ...note, body: "Hai" });
  await device.reconcileReminder([note, checkin]);
  assert.equal([...items.keys()].filter(k => k.startsWith("fit-workout-")).length, 1);
  assert.equal([...items.keys()].filter(k => k.startsWith("fit-checkin-")).length, 1);
  await device.reconcileReminder(null, true);
  await device.reconcileReminder({ ...note, at: "2020-01-01T00:00:00Z" });
  assert.deepEqual([...items.keys()], ["other"]);
  assert.deepEqual(calls, ["schedule", "cancel", "schedule", "cancel", "schedule", "schedule", "cancel", "cancel"]);
});
