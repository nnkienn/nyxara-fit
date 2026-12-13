import type { components } from "./api/generated";
import type { InterfaceCopy } from "./copy/english";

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
export function todayAction(t: InterfaceCopy, status: components["schemas"]["TodayWorkout"]["status"]) {
  const continueWorkout = { label: t.dashboard.continueWorkout, destination: "workout" } as const;
  const viewWorkout = { label: t.dashboard.viewWorkout, destination: "workout" } as const;
  const viewWeek = { label: t.dashboard.viewWeek, destination: "week" } as const;
  return {
    no_plan: { hint: t.workout.noPlan, ...viewWeek },
    no_exercises: { hint: t.workout.noExercises, ...viewWeek },
    skipped: { hint: t.workout.overviewTitles.skipped, ...viewWeek },
    rest_day: { hint: t.workout.restDay, ...viewWeek },
    ready: { hint: t.dashboard.todayHint, label: t.workout.open, destination: "workout" as const },
    exercise: { hint: t.dashboard.workoutInProgress, ...continueWorkout },
    rest: { hint: t.workout.rest, ...continueWorkout },
    effort: { hint: t.workout.effortTitle, ...continueWorkout },
    ended: { hint: t.workout.overviewTitles.ended, ...viewWorkout },
    complete: { hint: t.workout.done, ...viewWorkout },
    stopped: { hint: t.workout.stopped, ...viewWorkout },
  }[status];
}
