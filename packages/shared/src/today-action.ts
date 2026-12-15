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

// nnkienn: hành động tập hôm nay độc lập với nhật ký bữa ăn
export function todayAction(t: InterfaceCopy, status: components["schemas"]["TodayWorkout"]["status"], simple = false) {
  const continueWorkout = { active: true, label: t.dashboard.continueWorkout, destination: "workout" } as const;
  const viewWorkout = { active: false, label: t.dashboard.viewWorkout, destination: "workout" } as const;
  const viewWeek = { active: false, label: t.dashboard.viewWeek, destination: "week" } as const;
  return {
    no_plan: { active: false, hint: t.workout.noPlan, label: t.plan.create, destination: "workout" as const },
    no_exercises: { hint: t.workout.noExercises, ...viewWeek },
    skipped: { hint: t.workout.overviewTitles.skipped, ...viewWeek },
    rest_day: { hint: t.workout.restDay, ...viewWeek },
    ready: { active: false, hint: simple ? t.coach.simpleDashboard : t.dashboard.todayHint, label: t.dashboard.viewToday, destination: "workout" as const },
    exercise: { hint: t.dashboard.workoutInProgress, ...continueWorkout },
    rest: { hint: t.workout.rest, ...continueWorkout },
    effort: { hint: t.workout.effortTitle, ...continueWorkout },
    ended: { hint: simple ? t.workout.noSets : t.workout.overviewTitles.ended, ...viewWorkout },
    complete: { hint: t.workout.done, ...viewWorkout },
    stopped: { hint: t.workout.stopped, ...viewWorkout },
  }[status];
}

type Activity = components["schemas"]["ActivityInput"];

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

// nnkienn: kiểm tra đầu vào một lần cho biểu mẫu hai nút trên cả hai nền tảng
export function simpleActivity(t: InterfaceCopy, kind: Activity["kind"], minutes: string, intensity: Activity["intensity"], name: string) {
  const optional = kind === "other" || kind === "pickleball";
  const levels = Object.keys(t.freeActivity.levels) as NonNullable<Activity["intensity"]>[];
  const valid = /^\d{1,3}$/.test(minutes) && Number(minutes) >= 1 && Number(minutes) <= 600
    && (optional || !!intensity) && (kind !== "other" || !!name.trim() && name.trim().length <= 60);
  return {
    kinds: Object.keys(t.freeActivity.kinds) as Activity["kind"][],
    levels: optional ? [...levels, null] : levels,
    body: valid ? { kind, minutes: Number(minutes), intensity, name: kind === "other" ? name.trim() : null } : undefined,
  };
}

// nnkienn: biểu tượng, mốc phút nhanh và mô tả ngắn cho biểu mẫu Ghi vận động trên web và mobile
export const activityKindIcons: Record<Activity["kind"], FitIconName> = {
  walking: "activityWalking",
  running: "activityRunning",
  cycling: "activityCycling",
  dancing: "activityDancing",
  swimming: "activitySwimming",
  pickleball: "activityPickleball",
  other: "activityOther",
};

export const activityMinutePresets = [10, 20, 30, 45, 60] as const;

export const activityIntensityOrder = ["light", "moderate", "vigorous"] as const satisfies readonly NonNullable<Activity["intensity"]>[];

export function activityLevelHint(t: InterfaceCopy, level: NonNullable<Activity["intensity"]>, kind: Activity["kind"] = "other"): string {
  return t.freeActivity.levelHints[kind][level];
}
