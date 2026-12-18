import assert from "node:assert/strict";
import { test } from "node:test";
import { standard } from "../src/copy/standard.ts";
import { gardenTimePeriod, habitTreeStripLine, habitTreeView } from "../src/habit-tree-view.ts";

import { treeArt } from "../src/habit-tree-art.ts";

// nnkienn: phản hồi HabitTree khi nghỉ theo lịch kèm các cờ đã tính từ backend
const tree = (overrides = {}) => ({
  day: "2026-12-10", watered_days: 4, stage: "sapling", stage_index: 2, next_stage: "tree", waterings_to_next: 3,
  cycle_number: 1, cycle_waterings: 4, mature_tree_count: 0, story_key: "pink_pot", speaker: "fit", scene: "window", returning: false,
  watered_today: false, can_water: false, mood: "waiting", goals_left: 1,
  is_quiet: false, stage_progress: 0.4, next_task: "water", is_harvest_next: false, is_fruit_stage: false,
  show_welcome_back: false, show_first_leaves_reply: false, stage_grew: false,
  stage_order: ["seed", "sprout", "sapling", "tree", "blossom", "fruit"],
  props: { has_yard: false, has_bench: false, has_butterfly: false, has_breeze: true, has_sunshine: true, has_dew: false },
  goals: {
    water: { done: false, current: 1500, target: 2000, remaining: 500, progress: 0.75 },
    meals: { done: true, current: 1, target: 1, remaining: 0, progress: 1 },
    workout: { done: true, state: "rest_day" },
  },
  ...overrides,
});

// nnkienn: số việc và lời thoại độc lập, ngày nghỉ vẫn có lời giải thích
test("shows the chapter alongside daily progress and rest status", () => {
  const view = habitTreeView(standard, "vi", tree());
  assert.equal(view.chapter, "Chiếc chậu hồng");
  assert.equal(view.headline, "Tưới thêm 3 lần nữa là mình thành cây lớn!");
  assert.equal(view.stageLabel, "Cây thứ 1 · đã tưới 4 lần · Cây con");
  assert.deepEqual(view.path.map(step => step.state), ["past", "past", "now", "next", "next", "next"]);
  assert.equal(view.items[0].progress, .75);
  assert.equal(view.tasksLeft, "còn 1 việc");
  for (const state of ["rest_day", "skipped", "screening", "stopped", "complete", "pending"]) {
    const goals = { ...tree().goals, workout: { done: state !== "pending", state } };
    const is_quiet = ["screening", "stopped"].includes(state);
    const result = habitTreeView(standard, "vi", tree({ goals, is_quiet }));
    assert.ok(result.items[2].value);
    assert.equal(result.quiet, is_quiet);
  }
});

// nnkienn: chào người quay lại nhưng không lấn át chương và người nói từ API
test("keeps the story when returning, ready to water or starting another cycle", () => {
  const copy = standard.habitTree;
  assert.equal(new Set(Object.values(copy.stories).map(story => story.title)).size, 12);
  const first = habitTreeView(standard, "vi", tree({
    story_key: "first_leaves", speaker: "tree", returning: true, can_water: true,
    show_welcome_back: true, show_first_leaves_reply: true,
  }));
  assert.deepEqual(first.lines.map(line => line.speaker), ["Fit", "Cây", "Fit"]);
  assert.equal(first.lines[0].text, copy.returning);
  const fruit = habitTreeView(standard, "vi", tree({ stage: "fruit", stage_index: 5, next_stage: "seed",
    waterings_to_next: 1, story_key: "green_apple", is_harvest_next: true, is_fruit_stage: true }));
  assert.match(fruit.headline, /1 lần tưới.*hái táo/);
  const seed = tree({ stage: "seed", stage_index: 0, cycle_number: 3, mature_tree_count: 2,
    cycle_waterings: 0, watered_days: 42, story_key: "next_harvest", scene: "bench", stage_grew: true });
  assert.equal(fruit.grew(seed), copy.stories.next_harvest.title);
  const next = habitTreeView(standard, "vi", seed);
  assert.match(next.stageLabel, /Cây thứ 3.*0 lần/);
  assert.match(next.history, /2 cây.*42 lần/);
});

// nnkienn: thẻ tuần giữ cây cũ khi gieo hạt mới, từng việc thêm một hiệu ứng khác nhau theo props backend
test("renders mature trees behind the seed and independent goal details", () => {
  const seed = treeArt(0, "happy", 1, "garden", { has_yard: true, has_bench: false, has_butterfly: false, has_breeze: false, has_sunshine: false, has_dew: false });
  const next = treeArt(0, "happy", 2, "bench", { has_yard: true, has_bench: true, has_butterfly: false, has_breeze: false, has_sunshine: false, has_dew: false });
  assert.deepEqual(seed.plant, next.plant);
  assert.ok(next.background.length > seed.background.length);
  assert.notDeepEqual(seed.plant, treeArt(4, "happy", 1, "bench", { has_yard: true, has_bench: true, has_butterfly: false, has_breeze: false, has_sunshine: false, has_dew: false }).plant);
  // nnkienn: bật riêng từng việc trên cùng một cảnh
  const scene = task => treeArt(2, "waiting", 0, "window", {
    has_yard: false, has_bench: false,
    has_butterfly: task === "workout", has_breeze: task === "workout",
    has_sunshine: task === "meals", has_dew: task === "water",
  }).background;
  const effects = ["water", "meals", "workout"].map(key => scene(key).slice(scene().length));
  assert.ok(effects.every(effect => effect.length));
  assert.equal(new Set(effects.map(effect => JSON.stringify(effect))).size, 3);
});

// nnkienn: vườn nhỏ — dải cây ở Dinh dưỡng chúc mừng việc vừa xong, mời tưới khi đủ việc, báo đã tưới
test("nutrition strip cheers the task that just finished", () => {
  const before = tree();
  const after = tree({ goals: { ...before.goals, water: { done: true, current: 2000, target: 2000, remaining: 0 } }, goals_left: 0, can_water: true });
  assert.equal(habitTreeStripLine(standard, "vi", after, before), standard.habitTree.stripReady);
  const meal = tree({ goals: { ...before.goals, meals: { done: false, current: 0, target: 1, remaining: 1 } }, goals_left: 2 });
  assert.equal(habitTreeStripLine(standard, "vi", before, meal), "Xong việc ghi một bữa ăn rồi, cây vui lắm nè!");
  assert.equal(habitTreeStripLine(standard, "vi", before), "Việc tiếp theo: uống nước.");
  assert.equal(habitTreeStripLine(standard, "vi", tree({ watered_today: true })), standard.habitTree.wateredToday);
});

// nnkienn: kiểm tra phân loại 5 khung giờ thực tế và ánh sáng ban đêm khác ban ngày
test("classifies real-time garden sky periods and swaps night lighting", () => {
  const at = hour => new Date(2026, 11, 18, hour, 15);
  assert.equal(gardenTimePeriod(at(6)), "dawn");
  assert.equal(gardenTimePeriod(at(9)), "morning");
  assert.equal(gardenTimePeriod(at(14)), "afternoon");
  assert.equal(gardenTimePeriod(at(17)), "sunset");
  assert.equal(gardenTimePeriod(at(21)), "night");
  assert.equal(gardenTimePeriod(at(2)), "night");
  const props = { has_yard: false, has_bench: false, has_butterfly: false, has_breeze: false, has_sunshine: true, has_dew: false };
  const dayArt = treeArt(1, "happy", 0, "window", props, "morning");
  const nightArt = treeArt(1, "happy", 0, "window", props, "night");
  assert.notDeepEqual(dayArt.background, nightArt.background);
});
