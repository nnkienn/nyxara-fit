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
const { activityChart, activityHistory, workoutCalendar, workoutWeekStats } = await import("../../../packages/shared/src/copy/workout.ts");
const { weeklyGardenView } = await import("../../../packages/shared/src/habit-tree-view.ts");
const { progressView, weightInput } = await import("../../../packages/shared/src/nutrition.ts");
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
  const workout = {
    status: "rest", exercise_number: 3, exercise_count: 3, untrained_count: 2, remaining_sets: 0,
    is_last_exercise: true, confirm_advance: true,
  };
  for (const [action, label] of [["resume", copy.resume], ["next", copy.next], ["finish", copy.endExercises]]) {
    const rest = restOptions({ ...workout, primary_action: action }, copy, false, number);
    assert.deepEqual(rest, { action, label, remaining: "Còn 0 hiệp" });
  }
  assert.equal(restOptions({ primary_action: "resume" }, copy, true, number).remaining, undefined);
  assert.match(finishQuestion(workout, copy, number), /2 bài/);
  assert.match(advancePrompt(workout, copy, number, false, "finish").detail, /2 bài/);
  assert.equal(advancePrompt(workout, copy, number, true, "resume"), undefined);
  assert.equal(advancePrompt({ ...workout, exercise_number: 1, is_last_exercise: false }, copy, number, true, "next").title, copy.next);
  assert.equal(advancePrompt({ ...workout, untrained_count: 0, confirm_advance: false }, copy, number, false, "next"), undefined);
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
  assert.match(result.next, /13\/12/);
  assert.doesNotMatch(result.next, /Đi bộ/);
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

// nnkienn: lịch giữ đúng ngày hiện tại, ngày nghỉ và buổi không ghi hiệp khi qua năm
test("workout calendar keeps seven dates and distinguishes ended from completed", () => {
  const sessions = ["done", "skipped", "missed", "ended", "today", "upcoming"].map((status, i) => ({
    status, day: ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-03"][i],
  }));
  const calendar_days = [
    { day: "2026-12-28", status: "done", is_today: false },
    { day: "2026-12-29", status: "skipped", is_today: false },
    { day: "2026-12-30", status: "missed", is_today: false },
    { day: "2026-12-31", status: "ended", is_today: false },
    { day: "2027-01-01", status: "today", is_today: true },
    { day: "2027-01-02", status: "rest", is_today: false },
    { day: "2027-01-03", status: "upcoming", is_today: false },
  ];
  const { days, legend } = workoutCalendar({ week_start: "2026-12-28", sessions, calendar_days }, t, "vi");
  assert.deepEqual(days.map(day => day.weekday), ["T2", "T3", "T4", "T5", "T6", "T7", "CN"]);
  assert.deepEqual(days.map(day => day.icon), ["check", "pause", "close", "history", "workout", "moon", "workout"]);
  assert.equal(days[3].label, t.planEdit.sessionStatus.ended);
  assert.match(days[4].heading, /Hôm nay.*01\/01/);
  assert.equal(days[5].session, undefined);
  assert.equal(legend.size, 6);
  assert.equal(legend.get("workout"), t.dashboard.weekPlanned);
});

// nnkienn: số tuần từ báo cáo, ngày nghỉ theo lịch vẫn xem được phút đã ghi
test("week rings, comparison and daily results use the reported window and units", () => {
  const totals = { completed_workouts: 1, active_days: 2, completed_sets: 4, activity_minutes: 17, partial_workouts: 1 };
  const report = {
    current: { start_day: "2026-12-28", end_day: "2027-01-03", through_day: "2026-12-29", totals },
    previous: { start_day: "2026-12-21", through_day: "2026-12-22", totals: { ...totals, activity_minutes: 0 } },
    goal_minutes: 12,
    planned_workouts: 3,
    active_days_goal: 7,
    days: [{ day: "2026-12-28", completed_sets: 4, activity_minutes: 0 },
      { day: "2026-12-29", completed_sets: 0, activity_minutes: 17 }],
  };
  const stats = workoutWeekStats(report, t, "vi");
  assert.deepEqual(stats.metrics.map(metric => metric.fraction), [1 / 3, 2 / 7, undefined, undefined]);
  assert.match(stats.periods, /21.12 – 22.12 → 28.12 – 29.12/);
  assert.match(stats.rule, /12 phút/);
  assert.match(stats.partial, /1 buổi/);
  assert.equal(stats.metrics[3].previous, "0 phút");
  assert.equal(stats.metrics[3].value, "17 phút");
  const calendar_days = ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]
    .map(day => ({ day, status: "rest", is_today: day === "2026-12-29" }));
  const { days } = workoutCalendar({ week_start: report.current.start_day, sessions: [], calendar_days }, t, "vi", report);
  assert.match(days[0].result, /4/);
  assert.equal(days[1].status, "rest");
  assert.match(days[1].result, /17 phút/);
  assert.equal(days[2].result, "");
  const noPlan = workoutWeekStats({ ...report, planned_workouts: 0 }, interfaceCopy("en").t, "en");
  assert.equal(noPlan.metrics[0].fraction, undefined);
  assert.equal(noPlan.metrics[0].denominator, "");
  assert.equal(noPlan.metrics[3].value, "17 min");
});

// nnkienn: lịch sử ghép đúng ngày, phân biệt không có số liệu và giá trị bằng 0
test("activity history and charts preserve logged days, units, zero and future dates", () => {
  const totals = { completed_workouts: 1, completed_sets: 6, activity_minutes: 15 };
  const entries = [
    { day: "2026-12-30", kind: "walking", intensity: "light", minutes: 10, estimated_kcal: 0 },
    { day: "2026-12-30", kind: "other", name: "Leo cầu thang", minutes: 5, estimated_kcal: null },
  ];
  const report = {
    period: "week", current: { start_day: "2026-12-28", totals },
    previous: { totals: { ...totals, activity_minutes: 0 } },
    has_activity: true,
    days: [
      { day: "2026-12-28", completed_workouts: 1, completed_sets: 6, activity_minutes: 0, activities: [] },
      { day: "2026-12-29", completed_workouts: 0, completed_sets: 0, activity_minutes: 0, activities: [] },
      { day: "2026-12-30", completed_workouts: 0, completed_sets: 0, activity_minutes: 15, activities: entries },
    ],
  };
  const history = activityHistory(report, t, "vi");
  assert.deepEqual(history.map(item => item.day), ["2026-12-30", "2026-12-28"]);
  assert.equal(history[0].minutes, "15 phút");
  assert.match(history[0].activities[0].detail, /Nhẹ.*0 kcal/);
  assert.equal(history[0].activities[1].detail, "");
  assert.equal(history[0].activities[1].name, "Leo cầu thang");
  assert.deepEqual(history[1].workout, ["1 buổi theo lịch", "6 hiệp"]);
  assert.equal(history[1].activities.length, 0);
  const { metrics: [, sets, minutes], defaultIndex } = activityChart(report, t, "vi");
  assert.equal(defaultIndex, 0);
  assert.equal(sets.points.length, 3);
  assert.equal(sets.points[0].fraction, 1);
  assert.equal(sets.points[0].summary, "1 buổi · 6 hiệp · 0 phút ngoài lịch");
  assert.equal(sets.points[1].value, "0");
  assert.equal(minutes.previous, "0 phút");
  assert.equal(minutes.points[2].value, "15 phút");
  assert.equal(activityChart({ ...report, period: "month" }, t, "vi").metrics[1].points.length, 3);
  assert.equal(activityChart({ ...report, days: report.days.slice(0, 1) }, t, "vi").defaultIndex, -1);
  const current = { totals: { completed_sets: 0, completed_workouts: 0, activity_minutes: 0, weigh_ins: 1 } };
  assert.equal(activityChart({ ...report, current, has_activity: false }, t, "vi").hasActivity, false);
  current.totals.activity_minutes = 5;
  assert.equal(activityChart({ ...report, current, has_activity: true }, t, "vi").defaultIndex, 2);
});

// nnkienn: chương truyện do máy chủ chọn, số lượt tưới chỉ tính trong tuần
test("progress uses the selected week's garden, calories, and measured weights", () => {
  const totals = { completed_workouts: 2, completed_sets: 6, activity_minutes: 0, weigh_ins: 2,
    nutrition: { confirmed_meals: 3 }, average_calories: 1451, last_weight_kg: 61, weight_change_kg: -1 };
  const report = { period: "week", current: { totals }, previous: { totals: {} }, is_empty: false, days: [
    { day: "2026-12-14", weight_kg: 62 }, { day: "2026-12-15", weight_kg: null },
    { day: "2026-12-16", weight_kg: 61 },
  ] };
  const summary = {
    report, garden: { story_key: "first_flower", speaker: "tree" }, watered_days: 3,
    garden_message_key: "week_together", is_empty: false,
  };
  const story = weeklyGardenView(t, "vi", summary);
  assert.equal(story.story.title, t.habitTree.stories.first_flower.title);
  assert.equal(story.speaker, t.habitTree.speakers.tree);
  assert.match(story.message, /2 buổi.*3 ngày/);
  assert.equal(weeklyGardenView(t, "vi", { report, garden: null }), undefined);
  const view = progressView(report, t, "vi", summary);
  assert.deepEqual(view.weights.map(point => point.kg), [62, 61]);
  assert.equal(view.food[0][1], number.format(1451) + " kcal");
  const empty = { ...report, current: { totals: {} }, days: [], is_empty: true };
  assert.equal(progressView(empty, t, "vi").empty, true);
  assert.equal(progressView(empty, t, "vi", summary).empty, false);
});

// nnkienn: số cân nhập tay và đọc từ ảnh dùng cùng giới hạn của nhật ký
test("weight input accepts decimal commas and dots without rounding", () => {
  assert.equal(weightInput(" 49,8 "), "49.8");
  for (const value of ["30", "77.75", "250.00"]) assert.equal(weightInput(value), value);
  for (const value of ["", "29,99", "250.01", "77.777", "49,", "5e1", "49,8.2"]) assert.equal(weightInput(value), undefined);
});
