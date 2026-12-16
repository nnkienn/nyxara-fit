import assert from "node:assert/strict";
import { test } from "node:test";
import { settingsSection, settingsSections } from "../src/modules/settings/settings-section.ts";

// nnkienn: kiểm tra mở trực tiếp từng mục theo trạng thái API và chế độ giao diện
test("settings links respect onboarding, screening and simple mode", () => {
  const ready = { stage: "ready", plan_status: "ready", choose_starting_goal: false };
  const standard = settingsSections(ready, false);
  for (const key of ["general", "profile", "screening", "goal", "memory", "notifications", "data", "withdraw"]) {
    assert.equal(settingsSection(key, standard), key);
  }
  for (const key of ["billing", null, "constructor", "unknown"]) assert.equal(settingsSection(key, standard), undefined);
  const simple = settingsSections(ready, true);
  assert.equal(settingsSection("billing", simple), "billing");
  assert.equal(settingsSection("general", simple), undefined);
  assert.equal(settingsSection("profile", simple), undefined);
  assert.equal(settingsSection("screening", settingsSections({ ...ready, plan_status: "needs_screening" }, false)), undefined);
  assert.equal(settingsSection("goal", settingsSections({ ...ready, choose_starting_goal: true }, false)), undefined);
  const pending = settingsSections({ ...ready, stage: "consent" }, false);
  assert.equal(settingsSection("notifications", simple), "notifications");
  assert.equal(settingsSection("notifications", pending), undefined);
  assert.equal(settingsSection("memory", pending), undefined);
  assert.equal(settingsSection("data", pending), "data");
});
