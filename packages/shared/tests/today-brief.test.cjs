const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { test } = require("node:test");
const { ModuleKind, transpileModule } = require("typescript");

const previousLoader = require.extensions[".ts"];
// nnkienn: nạp module TypeScript có import không đuôi bằng compiler đã có trong workspace
require.extensions[".ts"] = (module, filename) => {
  module._compile(transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText, filename);
};
const { standard } = require("../src/copy/standard.ts");
const { todayBriefText } = require("../src/today-brief.ts");
if (previousLoader) require.extensions[".ts"] = previousLoader;
else delete require.extensions[".ts"];

const brief = {
  day: "2026-12-11", part_of_day: "evening", goal: "lose_fat", setting: "gym", painful_joints: ["knee"],
  sessions_per_week: 3, week_completed: 1, week_planned: 3, streak_weeks: 4, next_day: "2026-12-14",
  weight: { latest: { day: "2026-12-11", weight_kg: 77.4 }, day_change_kg: null, trend_kg: -0.62, fluctuation: false },
};

// nnkienn: chữ của tóm tắt Hôm nay lấy đúng số backend, ẩn phần chưa có dữ liệu
test("builds greeting, basis, streak, next session and signed weight trend", () => {
  const text = todayBriefText(standard, brief, "vi");
  assert.equal(text.greeting, "Chào buổi tối");
  assert.deepEqual(text.basis, ["Giảm mỡ", "Phòng tập", "Nhẹ cho gối"]);
  assert.equal(text.streak, "4 tuần liên tiếp");
  assert.match(text.next, /^Buổi kế tiếp: .*14\/12$/);
  assert.equal(text.trend, "-0,6 kg so với 2 tuần trước");

  const empty = todayBriefText(standard, { ...brief, streak_weeks: 0, next_day: null,
    weight: { ...brief.weight, trend_kg: null } }, "vi");
  assert.deepEqual([empty.streak, empty.next, empty.trend], [undefined, undefined, undefined]);
});
