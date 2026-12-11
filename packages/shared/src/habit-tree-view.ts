import type { components } from "./api/generated";
import type { InterfaceCopy } from "./copy/english";

type HabitTree = components["schemas"]["HabitTree"];
type Stage = HabitTree["stage"];

const fill = (text: string, values: Record<string, string>) =>
  Object.entries(values).reduce((result, [key, value]) => result.replaceAll(`{${key}}`, value), text);

// nnkienn: vườn nhỏ — web và Expo dùng chung lời thoại, tiêu đề, hành trình và ba việc; số liệu lấy nguyên từ backend
export function habitTreeView(t: InterfaceCopy, locale: string, tree: HabitTree) {
  const copy = t.habitTree;
  const number = new Intl.NumberFormat(locale);
  const { water, meals, workout } = tree.goals;
  const stage = copy.stages[tree.stage];
  const fruit = tree.stage === "fruit";
  const items = [
    { key: "water", done: water.done, label: copy.water, progress: Math.min(1, water.current / water.target),
      value: fill(water.done ? copy.waterDone : copy.waterLeft, { amount: number.format(water.done ? water.current : water.remaining) }) },
    { key: "meals", done: meals.done, label: copy.meals, progress: meals.done ? 1 : 0,
      value: meals.done ? fill(copy.mealsProgress, { current: number.format(meals.current) }) : copy.mealsEmpty },
    { key: "workout", done: workout.done, label: copy.workoutLabel, progress: workout.done ? 1 : 0, value: copy.workout[workout.state] },
  ] as const;
  const nextTask = items.find(item => !item.done);
  // nnkienn: Fit nói ở mốc hạt mầm và ra táo; còn lại cây tự nói theo việc đang thiếu
  const fitSpeaks = tree.mood !== "crying" && !tree.can_water && (tree.stage === "seed" || fruit);
  const speech = tree.mood === "crying" ? copy.speech.crying
    : tree.can_water ? copy.speech.ready
    : fitSpeaks ? copy.speech[fruit ? "fruit" : "seed"]
    : tree.watered_today || !nextTask ? copy.speech.happy
    : fill(copy.speech[nextTask.key], { amount: number.format(water.remaining) });
  const grow = (next: Stage) => fill(copy.grew, { grow: copy.grows[next], stage: copy.stages[next] });
  return {
    stage, fruit, items, speech, fitSpeaks, fitShown: tree.stage === "seed" || fruit,
    stageLabel: `${stage} · ${fill(copy.watered, { count: number.format(tree.watered_days) })}`,
    headline: tree.next_stage == null || tree.waterings_to_next == null ? copy.fullGrown
      : fill(copy.nextStage, { count: number.format(tree.waterings_to_next), grow: copy.grows[tree.next_stage] }),
    path: (Object.keys(copy.stages) as Stage[]).map((key, index) => ({
      key, label: copy.stages[key], state: index < tree.stage_index ? "past" : index === tree.stage_index ? "now" : "next",
    })),
    tasksLeft: tree.goals_left ? fill(copy.tasksLeft, { count: number.format(tree.goals_left) }) : copy.allDone,
    status: tree.watered_today ? copy.wateredToday : copy.waterHint,
    artLabel: fill(copy.art, { stage, mood: copy.moods[tree.mood] }),
    nextTask: !tree.watered_today && nextTask ? fill(copy.nextTask, { task: nextTask.label.toLocaleLowerCase(locale) }) : "",
    grew: (next: HabitTree) => next.stage !== tree.stage ? grow(next.stage) : "",
  };
}

// nnkienn: vườn nhỏ — sau một lần ghi ở trang Dinh dưỡng, chọn câu báo cho dải cây: đủ việc thì mời về tưới, vừa xong một việc thì chúc mừng
export function habitTreeStripLine(t: InterfaceCopy, locale: string, tree: HabitTree, before?: HabitTree) {
  const copy = t.habitTree;
  if (tree.watered_today) return copy.wateredToday;
  if (tree.can_water) return copy.stripReady;
  const view = habitTreeView(t, locale, tree);
  const finished = before && view.items.find(item => item.done && !before.goals[item.key].done);
  return finished ? fill(copy.taskDone, { task: finished.label.toLocaleLowerCase(locale) }) : view.nextTask;
}
