import assert from "node:assert/strict";
import { test } from "node:test";
import { settingsSection, settingsSections } from "../src/modules/settings/settings-section.ts";

// nnkienn: kiểm tra mở trực tiếp từng mục theo danh sách mục khả dụng backend trả về
test("settings links respect backend available and simple section lists", () => {
  const ready = {
    available_settings_sections: ["general", "profile", "screening", "goal", "memory", "notifications", "data", "withdraw"],
    simple_settings_sections: ["billing", "notifications", "data", "withdraw"],
  };
  const standard = settingsSections(ready, false);
  for (const key of ["general", "profile", "screening", "goal", "memory", "notifications", "data", "withdraw"]) {
    assert.equal(settingsSection(key, standard), key);
  }
  for (const key of ["billing", null, "constructor", "unknown"]) assert.equal(settingsSection(key, standard), undefined);
  const simple = settingsSections(ready, true);
  assert.equal(settingsSection("billing", simple), "billing");
  assert.equal(settingsSection("general", simple), undefined);
  assert.equal(settingsSection("profile", simple), undefined);
  assert.equal(settingsSection("notifications", simple), "notifications");
  const pending = settingsSections({
    available_settings_sections: ["general", "data", "withdraw"],
    simple_settings_sections: ["billing", "data", "withdraw"],
  }, false);
  assert.equal(settingsSection("notifications", pending), undefined);
  assert.equal(settingsSection("memory", pending), undefined);
  assert.equal(settingsSection("data", pending), "data");
});
