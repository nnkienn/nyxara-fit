import assert from "node:assert/strict";
import { test } from "node:test";
import { standard } from "../src/copy/standard.ts";
import { habitTreeStripLine, habitTreeView } from "../src/habit-tree-view.ts";

const tree = (overrides = {}) => ({
  day: "2026-12-10", watered_days: 4, stage: "sapling", stage_index: 2, next_stage: "tree", waterings_to_next: 3,
  watered_today: false, can_water: false, mood: "waiting", goals_left: 1,
  goals: {
    water: { done: false, current: 1500, target: 2000, remaining: 500 },
    meals: { done: true, current: 1, target: 1, remaining: 0 },
    workout: { done: true, state: "rest" },
  },
  ...overrides,
});

// nnkienn: vườn nhỏ — cây nói việc đang thiếu, tiêu đề đếm lần tưới, hành trình đánh dấu đúng mốc
test("tree speaks the missing task and counts waterings to the next stage", () => {
  const view = habitTreeView(standard, "vi", tree());
  assert.equal(view.speech, "Khát quá à… thêm 500 ml nước nữa nha!");
  assert.equal(view.headline, "Tưới thêm 3 lần nữa là mình thành cây lớn!");
  assert.equal(view.stageLabel, "Cây con · đã tưới 4 lần");
  assert.deepEqual(view.path.map(step => step.state), ["past", "past", "now", "next", "next", "next"]);
  assert.equal(view.items[0].progress, .75);
  assert.equal(view.tasksLeft, "còn 1 việc");
});

// nnkienn: vườn nhỏ — khóc và sẵn sàng tưới thắng lời theo việc; Fit chỉ nói ở hạt mầm và ra táo; lên mốc báo bằng giọng cây
test("mood, ready state and Fit lines take priority in the right order", () => {
  assert.equal(habitTreeView(standard, "vi", tree({ mood: "crying" })).speech, standard.habitTree.speech.crying);
  assert.equal(habitTreeView(standard, "vi", tree({ can_water: true, goals_left: 0 })).speech, standard.habitTree.speech.ready);
  const seed = habitTreeView(standard, "vi", tree({ stage: "seed", stage_index: 0 }));
  assert.equal(seed.fitSpeaks, true);
  const fruit = habitTreeView(standard, "vi", tree({ stage: "fruit", stage_index: 5, next_stage: null, waterings_to_next: null }));
  assert.equal(fruit.headline, standard.habitTree.fullGrown);
  assert.equal(habitTreeView(standard, "vi", tree()).grew(tree({ stage: "tree" })), "Mình thành cây lớn rồi nè!");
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
