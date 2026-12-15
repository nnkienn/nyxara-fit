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
  const story = copy.stories[tree.story_key];
  const quiet = workout.state === "screening" || workout.state === "stopped";
  const lines = [
    ...(tree.returning ? [{ speaker: copy.speakers.fit, text: copy.returning }] : []),
    { speaker: copy.speakers[tree.speaker], text: story.line },
    ...(tree.story_key === "first_leaves" ? [{ speaker: copy.speakers.fit, text: copy.reply }] : []),
  ];
  const cycle = fill(copy.cycle, { number: number.format(tree.cycle_number), count: number.format(tree.cycle_waterings) });
  const mature = fill(copy.mature, { count: number.format(tree.mature_tree_count) });
  return {
    stage, fruit, items, lines, quiet, chapter: story.title,
    stageLabel: `${cycle} · ${stage}`,
    history: `${mature} · ${fill(copy.watered, { count: number.format(tree.watered_days) })}`,
    headline: fill(tree.next_stage === "seed" ? copy.harvest : copy.nextStage,
      { count: number.format(tree.waterings_to_next), grow: copy.grows[tree.next_stage] }),
    path: (Object.keys(copy.stages) as Stage[]).map((key, index) => ({
      key, label: copy.stages[key], state: index < tree.stage_index ? "past" : index === tree.stage_index ? "now" : "next",
    })),
    tasksLeft: tree.goals_left ? fill(copy.tasksLeft, { count: number.format(tree.goals_left) }) : copy.allDone,
    status: tree.watered_today ? copy.wateredToday : copy.waterHint,
    artLabel: fill(copy.art, { stage, mood: copy.moods[tree.mood] }),
    nextTask: !tree.watered_today && nextTask ? fill(copy.nextTask, { task: nextTask.label.toLocaleLowerCase(locale) }) : "",
    grew: (next: HabitTree) => next.story_key !== tree.story_key ? copy.stories[next.story_key].title : "",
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

// nnkienn: lời của Fit dùng đúng số buổi, lượt tưới và chương truyện của tuần được chọn
export function weeklyGardenView(t: InterfaceCopy, locale: string, summary: components["schemas"]["WeeklySummary"]) {
  const { garden, watered_days, report } = summary;
  if (!garden || watered_days == null) return;
  const { completed_workouts, activity_minutes, nutrition } = report.current.totals;
  const n = new Intl.NumberFormat(locale);
  const copy = t.journal;
  const message = completed_workouts ? (watered_days ? copy.weekTogether : copy.weekTrained)
    : watered_days ? copy.weekWatered : activity_minutes ? copy.weekMoved
    : nutrition?.confirmed_meals ? copy.weekMeals : copy.weekStart;
  return {
    garden, story: t.habitTree.stories[garden.story_key], speaker: t.habitTree.speakers[garden.speaker],
    message: fill(message, { sessions: n.format(completed_workouts), days: n.format(watered_days),
      minutes: n.format(activity_minutes), meals: n.format(nutrition?.confirmed_meals ?? 0) }),
  };
}
