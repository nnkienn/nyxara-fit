const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { test } = require("node:test");
const { ModuleKind, transpileModule } = require("typescript");

const previousLoader = require.extensions[".ts"];
// nnkienn: nạp client TypeScript bằng compiler đã có trong workspace
require.extensions[".ts"] = (module, filename) => {
  const source = readFileSync(filename, "utf8");
  module._compile(transpileModule(source, {
    compilerOptions: { module: ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText, filename);
};
const { createFitApi, FitApiError } = require("../src/api/client.ts");
const { previewPlanChange, savePlanChange, previewWorkoutSwap, shiftCalendarDay } = require("../src/plan-edits.ts");
if (previousLoader) require.extensions[".ts"] = previousLoader;
else delete require.extensions[".ts"];

// nnkienn: giữ nguyên ngày lịch khi chuyển qua ranh giới tháng, năm và ngày nhuận
test("nutrition calendar shifts civil dates", () => {
  assert.equal(shiftCalendarDay("2026-01-01", -1), "2025-12-31");
  assert.equal(shiftCalendarDay("2028-02-29", 1), "2028-03-01");
  assert.equal(shiftCalendarDay("2028-03-01", -1), "2028-02-29");
});

// nnkienn: gửi đúng session, vị trí và revision, đồng thời loại bỏ phản hồi đã cũ
test("plan changes use server choices and reject stale previews", async () => {
  const requests = [];
  const preview = { plan_id: "plan", day: "2026-12-07", revision: 7 };
  const plan = { id: "plan", revision: 7 };
  const session = { id: "session", day: preview.day };
  const option = { exercise_id: "wall-push-up", name_vi: "Chống đẩy tường" };
  const api = createFitApi("https://fit.test", async request => {
    const path = new URL(request.url).pathname;
    const body = request.body ? await request.json() : undefined;
    requests.push([request.method, path, body]);
    if (request.method !== "GET") return Response.json({ ...plan, revision: 8 });
    return Response.json(path.endsWith("/schedule")
      ? { ...preview, session_id: session.id, available_days: ["2026-12-08"] }
      : { ...preview, alternatives: [option] });
  });

  const move = await previewPlanChange(api, "profile", plan, session, "vi");
  assert.deepEqual(move.options.map(item => item.value), ["2026-12-08"]);
  assert.equal((await savePlanChange(api, move, move.options[0].value)).revision, 8);
  const replace = await previewPlanChange(api, "profile", plan, session, "vi", 0);
  assert.deepEqual(replace.options, [{ value: option.exercise_id, label: option.name_vi }]);
  await savePlanChange(api, replace, replace.options[0].value);
  const add = await previewPlanChange(api, "profile", plan, session, "vi", "add");
  await savePlanChange(api, add, add.options[0].value);

  const base = "/plans/profile/sessions/session";
  assert.deepEqual(requests, [
    ["GET", base + "/schedule", undefined],
    ["PUT", base + "/schedule", { day: "2026-12-08", revision: 7 }],
    ["GET", base + "/exercises/0/alternatives", undefined],
    ["PUT", base + "/exercises/0", { exercise_id: "wall-push-up", revision: 7 }],
    ["GET", base + "/additions", undefined],
    ["POST", base + "/exercises", { exercise_id: "wall-push-up", revision: 7 }],
  ]);
  await assert.rejects(previewPlanChange(api, "profile", { ...plan, revision: 6 }, session, "vi"),
    { name: FitApiError.name, status: 409 });
  assert.equal((await previewWorkoutSwap(api, preview)).alternatives[0].exercise_id, option.exercise_id);
  await assert.rejects(previewWorkoutSwap(api, { ...preview, day: "2026-12-08" }),
    { name: FitApiError.name, status: 409 });
});
