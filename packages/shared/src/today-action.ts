import type { components } from "./api/generated";
import type { InterfaceCopy } from "./copy/english";
import type { FitIconName } from "./icons";

// nnkienn: định dạng liều và mức tạ từ cùng bản xem trước cho web và Expo
export function workoutDose(t: InterfaceCopy, number: Intl.NumberFormat, rx: components["schemas"]["Prescription"]) {
  const reps = rx.rep_min === rx.rep_max ? number.format(rx.rep_min)
    : `${number.format(rx.rep_min)}–${number.format(rx.rep_max)}`;
  return {
    volume: t.workout.prescription.replace("{sets}", number.format(rx.sets)).replace("{reps}", reps),
    weight: rx.weight_kg == null ? undefined : t.planEdit.weightValue.replace("{weight}", number.format(rx.weight_kg)),
  };
}

type TodayWorkout = components["schemas"]["TodayWorkout"];
type WorkoutCta = NonNullable<TodayWorkout["cta"]>;

// nnkienn: chỉ ánh xạ nhãn hiển thị theo cta do backend quyết định
export function todayAction(
  t: InterfaceCopy,
  workout: Pick<TodayWorkout, "status" | "cta">,
  simple = false,
) {
  const cta: WorkoutCta = workout.cta ?? { active: false, destination: "workout", kind: "done" };
  const labelByKind: Record<WorkoutCta["kind"], string> = {
    create_plan: t.plan.create,
    no_exercises: t.dashboard.viewWeek,
    skipped: t.dashboard.viewWeek,
    rest_day: t.dashboard.viewWeek,
    start: t.dashboard.viewToday,
    continue: t.dashboard.continueWorkout,
    done: t.dashboard.viewWorkout,
    ended: t.dashboard.viewWorkout,
    stopped: t.dashboard.viewWorkout,
  };
  const hintByStatus: Record<TodayWorkout["status"], string> = {
    no_plan: t.workout.noPlan,
    no_exercises: t.workout.noExercises,
    skipped: t.workout.overviewTitles.skipped,
    rest_day: t.workout.restDay,
    ready: simple ? t.coach.simpleDashboard : t.dashboard.todayHint,
    exercise: t.dashboard.workoutInProgress,
    rest: t.dashboard.workoutInProgress,
    effort: t.workout.effortTitle,
    ended: simple ? t.workout.noSets : t.workout.overviewTitles.ended,
    complete: t.workout.done,
    stopped: t.workout.stopped,
  };
  return {
    active: cta.active,
    destination: cta.destination,
    kind: cta.kind,
    label: labelByKind[cta.kind],
    hint: hintByStatus[workout.status],
  };
}

type Activity = components["schemas"]["ActivityInput"];
type ActivityOptions = components["schemas"]["ActivityOptions"];

// nnkienn: định dạng số bài tập đúng số ít/số nhiều theo ngôn ngữ đang xem
export function formatExerciseCount(t: InterfaceCopy, number: Intl.NumberFormat, count: number): string {
  const template = count === 1 ? t.dashboard.exerciseCountOne : t.dashboard.exerciseCount;
  return template.replace("{count}", number.format(count));
}

// nnkienn: các lựa chọn luôn hiện trên Hôm nay ở chế độ Đơn giản
export function simpleTodayChoices(t: InterfaceCopy, settings: string, workout?: string) {
  return {
    workout: workout ?? t.retry,
    water: t.dashboard.waterAdd,
    activity: t.freeActivity.open,
    meal: t.journal.logMeal,
    settings,
  };
}

// nnkienn: đọc danh mục, luật miễn mức và giới hạn phút từ siêu dữ liệu backend cấp
export function simpleActivity(
  options: ActivityOptions,
  kind: Activity["kind"],
  minutes: string,
  intensity: Activity["intensity"],
  name: string,
) {
  const kindSpecs = options.kinds ?? [];
  const intensities = options.intensities ?? [];
  const spec = kindSpecs.find(item => item.kind === kind);
  const optional = spec ? !spec.intensity_required : false;
  const requiresName = spec ? spec.requires_name : false;
  const parsed = Number(minutes);
  const minMinutes = options.min_minutes ?? 1;
  const maxMinutes = options.max_minutes ?? 600;
  const maxName = options.max_name_length ?? 60;
  const valid = /^\d{1,3}$/.test(minutes) && parsed >= minMinutes && parsed <= maxMinutes
    && (optional || !!intensity) && (!requiresName || (!!name.trim() && name.trim().length <= maxName));
  return {
    kinds: kindSpecs.map(item => item.kind),
    optional,
    requiresName,
    levels: optional ? [...intensities, null] : [...intensities],
    body: valid ? { kind, minutes: parsed, intensity, name: requiresName ? name.trim() : null } : undefined,
  };
}

// nnkienn: biểu tượng cho từng loại vận động trên web và mobile
export const activityKindIcons: Record<Activity["kind"], FitIconName> = {
  walking: "activityWalking",
  running: "activityRunning",
  cycling: "activityCycling",
  dancing: "activityDancing",
  swimming: "activitySwimming",
  pickleball: "activityPickleball",
  other: "activityOther",
};

export function activityLevelHint(t: InterfaceCopy, level: NonNullable<Activity["intensity"]>, kind: Activity["kind"] = "other"): string {
  return t.freeActivity.levelHints[kind][level];
}
