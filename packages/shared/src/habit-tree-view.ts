import type { components } from "./api/generated";
import type { InterfaceCopy } from "./copy/english";

type HabitTree = components["schemas"]["HabitTree"];
type Stage = HabitTree["stage"];
type GardenMessageKey = NonNullable<components["schemas"]["WeeklySummary"]["garden_message_key"]>;
export type GardenTimePeriod = "dawn" | "morning" | "afternoon" | "sunset" | "night";

// nnkienn: xác định khung thời gian thực tế trong ngày cho bầu trời và không khí Vườn nhỏ
export function gardenTimePeriod(now: Date = new Date()): GardenTimePeriod {
  const hour = now.getHours();
  if (hour >= 5 && hour < 8) return "dawn";
  if (hour >= 8 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 19) return "sunset";
  return "night";
}

const fill = (text: string, values: Record<string, string>) =>
  Object.entries(values).reduce((result, [key, value]) => result.replaceAll(`{${key}}`, value), text);

// nnkienn: vườn nhỏ — chỉ định dạng lời thoại và nhãn hiển thị từ các cờ backend đã tính sẵn
export function habitTreeView(t: InterfaceCopy, locale: string, tree: HabitTree) {
  const copy = t.habitTree;
  const number = new Intl.NumberFormat(locale);
  const { water, meals, workout } = tree.goals;
  const stage = copy.stages[tree.stage];
  const fruit = Boolean(tree.is_fruit_stage);
  const items = [
    { key: "water", done: water.done, label: copy.water, progress: water.progress ?? 0,
      value: fill(water.done ? copy.waterDone : copy.waterLeft, { amount: number.format(water.done ? water.current : water.remaining) }) },
    { key: "meals", done: meals.done, label: copy.meals, progress: meals.progress ?? (meals.done ? 1 : 0),
      value: meals.done ? fill(copy.mealsProgress, { current: number.format(meals.current) }) : copy.mealsEmpty },
    { key: "workout", done: workout.done, label: copy.workoutLabel, progress: workout.done ? 1 : 0, value: copy.workout[workout.state] },
  ] as const;
  const nextItem = tree.next_task ? items.find(item => item.key === tree.next_task) : undefined;
  const story = copy.stories[tree.story_key];
  const quiet = Boolean(tree.is_quiet);
  const lines = [
    ...(tree.show_welcome_back ? [{ speaker: copy.speakers.fit, text: copy.returning }] : []),
    { speaker: copy.speakers[tree.speaker], text: story.line },
    ...(tree.show_first_leaves_reply ? [{ speaker: copy.speakers.fit, text: copy.reply }] : []),
  ];
  const cycle = fill(copy.cycle, { number: number.format(tree.cycle_number), count: number.format(tree.cycle_waterings) });
  const mature = fill(copy.mature, { count: number.format(tree.mature_tree_count) });
  const order: readonly Stage[] = tree.stage_order?.length ? tree.stage_order : (Object.keys(copy.stages) as Stage[]);
  return {
    stage, fruit, items, lines, quiet, chapter: story.title,
    stageProgress: tree.stage_progress ?? 0,
    stageLabel: `${cycle} · ${stage}`,
    history: `${mature} · ${fill(copy.watered, { count: number.format(tree.watered_days) })}`,
    headline: fill(tree.is_harvest_next ? copy.harvest : copy.nextStage,
      { count: number.format(tree.waterings_to_next), grow: copy.grows[tree.next_stage] }),
    path: order.map((key, index) => ({
      key, label: copy.stages[key], state: index < tree.stage_index ? "past" : index === tree.stage_index ? "now" : "next",
    })),
    // nnkienn: dùng số ít/số nhiều tự nhiên cho số việc còn lại của vườn nhỏ
    tasksLeft: tree.goals_left
      ? fill(tree.goals_left === 1 ? copy.tasksLeftOne : copy.tasksLeft, { count: number.format(tree.goals_left) })
      : copy.allDone,
    status: tree.watered_today ? copy.wateredToday : copy.waterHint,
    artLabel: fill(copy.art, { stage, mood: copy.moods[tree.mood] }),
    nextTask: !tree.watered_today && nextItem ? fill(copy.nextTask, { task: nextItem.label.toLocaleLowerCase(locale) }) : "",
    grew: (next: HabitTree) => next.stage_grew ? copy.stories[next.story_key].title : "",
  };
}

// nnkienn: vườn nhỏ — chọn câu báo cho dải cây từ trạng thái backend
export function habitTreeStripLine(t: InterfaceCopy, locale: string, tree: HabitTree, before?: HabitTree) {
  const copy = t.habitTree;
  if (tree.watered_today) return copy.wateredToday;
  if (tree.can_water) return copy.stripReady;
  const view = habitTreeView(t, locale, tree);
  const finished = before && view.items.find(item => item.done && !before.goals[item.key].done);
  return finished ? fill(copy.taskDone, { task: finished.label.toLocaleLowerCase(locale) }) : view.nextTask;
}

// nnkienn: lời của Fit dùng đúng khóa thông điệp tuần đã phân loại trên backend
export function weeklyGardenView(t: InterfaceCopy, locale: string, summary: components["schemas"]["WeeklySummary"]) {
  const { garden, watered_days, report, garden_message_key } = summary;
  if (!garden || watered_days == null) return;
  const { completed_workouts, activity_minutes, nutrition } = report.current.totals;
  const n = new Intl.NumberFormat(locale);
  const copy = t.journal;
  const templates: Record<GardenMessageKey, string> = {
    week_together: copy.weekTogether,
    week_trained: copy.weekTrained,
    week_watered: copy.weekWatered,
    week_moved: copy.weekMoved,
    week_meals: copy.weekMeals,
    week_start: copy.weekStart,
  };
  const message = templates[garden_message_key ?? "week_start"];
  return {
    garden, story: t.habitTree.stories[garden.story_key], speaker: t.habitTree.speakers[garden.speaker],
    message: fill(message, { sessions: n.format(completed_workouts), days: n.format(watered_days),
      minutes: n.format(activity_minutes), meals: n.format(nutrition?.confirmed_meals ?? 0) }),
  };
}
