import type { components } from "./api/generated";
import type { InterfaceCopy, Locale } from "./copy/english";
import { exerciseName } from "./exercise-locale";
import { formatPlanDate, inputWeight } from "./plan-edits";
import { formatExerciseCount } from "./today-action";

// nnkienn: đếm thời gian nghỉ từ lúc API lưu hiệp, kể cả khi mở lại màn hình
export function formatRestTime(startedAt: string, now: number): string {
  const seconds = Math.max(0, Math.floor((now - Date.parse(startedAt)) / 1000));
  const minutes = Math.floor(seconds / 60).toString().padStart(2, "0");
  return minutes + ":" + (seconds % 60).toString().padStart(2, "0");
}

type Workout = components["schemas"]["TodayWorkout"];
type Copy = InterfaceCopy["workout"];
type Step = Omit<components["schemas"]["WorkoutStepInput"], "plan_id" | "day" | "revision">;
export type WorkoutCommand = Step
  | Pick<components["schemas"]["FinishWorkoutInput"], "action" | "effort">
  | Pick<components["schemas"]["WorkoutPainInput"], "action" | "pain">
  | Pick<components["schemas"]["WorkoutSwapInput"], "action" | "exercise_id">
  | Pick<components["schemas"]["WorkoutSelectInput"], "action" | "position">;
export type InitialLoad = components["schemas"]["InitialLoadInput"];
export type RestAction = Extract<NonNullable<Workout["primary_action"]>, "resume" | "next" | "finish">;

// nnkienn: chỉ gửi dự định khi ghi hiệp đầu có số lần thực tế
export function recordSetInput(reps: string, weight: string, load?: InitialLoad | null): Step | undefined {
  const weight_kg = inputWeight(weight);
  if (!reps && weight_kg == null && !load) return { action: "record_set" };
  if (!/^\d+$/.test(reps) || Number(reps) < 1 || Number(reps) > 300 || Number.isNaN(weight_kg)) return;
  return { action: "record_set", reps: Number(reps), weight_kg, ...(load && { initial_load: load }) };
}

// nnkienn: hiện từng hiệp đã ghi, giữ nguyên thứ tự và tạ thực tế
export function setList(t: InterfaceCopy, number: Intl.NumberFormat, sets: components["schemas"]["SetLog"][] = []) {
  return sets.map(({ reps, weight_kg }) => {
    const count = t.workout.recordReps.replace("{count}", number.format(reps));
    return weight_kg == null ? count : count + " × " + t.planEdit.weightValue.replace("{weight}", number.format(weight_kg));
  }).join(" · ");
}

// nnkienn: không suy ra nút chính từ số hiệp, chỉ cho chuyển thủ công khi đang nghỉ
export function restOptions(workout: Workout, copy: Copy, simple: boolean, number: Intl.NumberFormat) {
  const action = workout.primary_action;
  if (action !== "resume" && action !== "next" && action !== "finish") return;
  const label = { resume: copy.resume, next: copy.next, finish: copy.endExercises }[action];
  const remaining = workout.remaining_sets == null ? undefined :
    (simple ? copy.remainingRounds : copy.remaining).replace("{count}", number.format(workout.remaining_sets));
  return { action, label, remaining } as const;
}

// nnkienn: dùng số bài chưa tập đã tính cả những bài bỏ qua trước khi tải lại
export function finishQuestion(workout: Workout, copy: Copy, number: Intl.NumberFormat) {
  return workout.untrained_count
    ? copy.untrained.replace("{count}", number.format(workout.untrained_count)) : copy.confirmFinish;
}

// nnkienn: chỉ tóm tắt buổi đã kết thúc, giữ đúng một điểm nổi bật và một thay đổi của vườn
export function workoutSummary(workout: Workout, t: InterfaceCopy, locale: Locale) {
  const result = workout.completion;
  if (!result || (workout.status !== "complete" && workout.status !== "ended")) return;
  const { highlight, next_session } = result;
  const number = new Intl.NumberFormat(locale);
  const copy = t.workout;
  const message = copy.highlights[highlight.kind].replace("{name}", exerciseName(locale, highlight));
  return {
    sets: number.format(result.completed_sets),
    exercises: formatExerciseCount(t, number, result.completed_exercises),
    highlight: highlight.kind === "beat_previous"
      ? `${message} ${setList(t, number, highlight.previous_sets)} → ${setList(t, number, highlight.sets)}` : message,
    garden: result.garden_change === "workout_goal_completed" ? copy.garden : "",
    week: t.dashboard.weekProgress.replace("{done}", number.format(result.week_completed))
      .replace("{planned}", number.format(result.week_planned)),
    next: next_session ? `${copy.nextWorkout} · ${formatPlanDate(next_session.day, locale)}`
      : copy.noUpcoming,
  };
}

// nnkienn: đọc thẳng cờ is_last_exercise và confirm_advance từ backend
export function advancePrompt(workout: Workout, copy: Copy, number: Intl.NumberFormat, simple: boolean, action: RestAction) {
  if (action === "resume") return;
  const last = action === "finish" || Boolean(workout.is_last_exercise);
  if (!simple && !workout.confirm_advance) return;
  const locale: Locale = number.resolvedOptions().locale.startsWith("en") ? "en" : "vi";
  return {
    title: last ? copy.endExercises : copy.next,
    detail: last ? finishQuestion(workout, copy, number) : workout.exercise ? exerciseName(locale, workout.exercise) : undefined,
  };
}
