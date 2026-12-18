import { apiData, FitApiError, type createFitApi } from "./api/client";
import type { components } from "./api/generated";
import { workoutDose } from "./today-action";
import type { InterfaceCopy, Locale } from "./copy/english";
import { exerciseName } from "./exercise-locale";

type FitApi = ReturnType<typeof createFitApi>;
type Plan = components["schemas"]["Plan"];
type Session = components["schemas"]["PlanSession"];
type Workout = components["schemas"]["TodayWorkout"];

export type ChangeOption = { value: string; label: string };
// nnkienn: position là vị trí bài cần đổi, "add" là thêm bài, bỏ trống là dời ngày
export type PlanChange = {
  path: { profile_id: string; session_id: string };
  position?: number | "add";
  revision: number;
  options: ChangeOption[];
};

// nnkienn: hiển thị ngày lịch của hồ sơ mà không chuyển sang múi giờ thiết bị
export function formatPlanDate(day: string, locale: Locale) {
  return new Intl.DateTimeFormat(locale, {
    weekday: "long", day: "2-digit", month: "2-digit", timeZone: "UTC",
  }).format(new Date(day + "T00:00:00Z"));
}

// nnkienn: chuyển ngày lịch của hồ sơ, độc lập múi giờ trên thiết bị
export function shiftCalendarDay(day: string, offset: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

// nnkienn: lấy ngày, bài thay thế hoặc bài được thêm từ đúng phiên bản lộ trình được hiển thị
export async function previewPlanChange(
  api: FitApi, profileId: string, plan: Pick<Plan, "id" | "revision">,
  session: Pick<Session, "id" | "day">, locale: Locale, position?: number | "add",
): Promise<PlanChange> {
  const path = { profile_id: profileId, session_id: session.id };
  const preview = position === undefined
    ? apiData(await api.GET("/plans/{profile_id}/sessions/{session_id}/schedule", { params: { path } }))
    : position === "add"
      ? apiData(await api.GET("/plans/{profile_id}/sessions/{session_id}/additions", { params: { path } }))
      : apiData(await api.GET("/plans/{profile_id}/sessions/{session_id}/exercises/{position}/alternatives", {
        params: { path: { ...path, position } },
      }));
  if (preview.plan_id !== plan.id || preview.revision !== (plan.revision ?? 0) || preview.day !== session.day) {
    throw new FitApiError(409);
  }
  const options = "available_days" in preview
    ? preview.available_days.map(day => ({ value: day, label: formatPlanDate(day, locale) }))
    : preview.alternatives.map(item => ({ value: item.exercise_id, label: exerciseName(locale, item) }));
  return { path, position, revision: preview.revision, options };
}

// nnkienn: áp dụng lựa chọn vào đúng buổi hoặc vị trí với revision từ phản hồi xem trước
export async function savePlanChange(api: FitApi, change: Omit<PlanChange, "options">, value: string) {
  const { path, position, revision } = change;
  if (position === undefined) {
    return apiData(await api.PUT("/plans/{profile_id}/sessions/{session_id}/schedule", {
      params: { path }, body: { day: value, revision },
    }));
  }
  return position === "add"
    ? apiData(await api.POST("/plans/{profile_id}/sessions/{session_id}/exercises", {
      params: { path }, body: { exercise_id: value, revision },
    }))
    : apiData(await api.PUT("/plans/{profile_id}/sessions/{session_id}/exercises/{position}", {
      params: { path: { ...path, position } }, body: { exercise_id: value, revision },
    }));
}

// nnkienn: chỉ hiện bài thay thế của chính bản xem buổi tập đang mở
export async function previewWorkoutSwap(api: FitApi, workout: Workout) {
  const preview = apiData(await api.GET("/workouts/today/alternatives"));
  if (preview.plan_id !== workout.plan_id || preview.day !== workout.day ||
      preview.revision !== (workout.revision ?? 0)) {
    throw new FitApiError(409);
  }
  return preview;
}

type InitialLoad = components["schemas"]["InitialLoadInput"];
type Prescription = components["schemas"]["Prescription"];
export type LoadFields = Record<keyof InitialLoad, string>;

// nnkienn: chỉ điền những trường đã có trong lịch
export function loadFields(rx?: Prescription | null): LoadFields {
  return {
    sets: String(rx?.sets ?? ""), rep_min: String(rx?.rep_min ?? ""), rep_max: String(rx?.rep_max ?? ""),
    weight_kg: String(rx?.weight_kg ?? ""), weight_step_kg: rx?.weight_kg == null ? "" : String(rx.weight_step_kg),
  };
}

// nnkienn: phân biệt ô trống với số kg sai, nhận dấu phẩy trên bàn phím tiếng Việt
export function inputWeight(value: string) {
  const text = value.trim().replace(",", ".");
  if (!text) return null;
  const kg = Number(text);
  return /^(?:\d+|\d*\.\d+)$/.test(text) && kg > 0 && kg <= 1000 ? kg : NaN;
}

// nnkienn: hai form dùng cùng giới hạn của InitialLoadInput
export function readLoad(fields: LoadFields): InitialLoad | undefined {
  const sets = Number(fields.sets);
  const rep_min = Number(fields.rep_min);
  const rep_max = Number(fields.rep_max);
  const weight_kg = inputWeight(fields.weight_kg);
  const weight_step_kg = inputWeight(fields.weight_step_kg);
  if (![fields.sets, fields.rep_min, fields.rep_max].every(value => /^\d+$/.test(value)) ||
      sets < 1 || sets > 30 || rep_min < 4 || rep_min > rep_max || rep_max > (weight_kg == null ? 20 : 100) ||
      Number.isNaN(weight_kg) || Number.isNaN(weight_step_kg) || (weight_kg == null) !== (weight_step_kg == null)) return;
  return { sets, rep_min, rep_max, weight_kg, weight_step_kg };
}

// nnkienn: hiển thị đủ số hiệp, số lần và tạ khi tập và khi so lịch
export function doseText(t: InterfaceCopy, number: Intl.NumberFormat, rx: InitialLoad, simple = false) {
  if (!simple) {
    const { volume, weight } = workoutDose(t, number, {
      ...rx, weight_kg: rx.weight_kg ?? null, weight_step_kg: rx.weight_step_kg ?? 0,
    });
    return [volume, weight].filter(Boolean).join(" · ");
  }
  const reps = rx.rep_min === rx.rep_max ? number.format(rx.rep_min)
    : `${number.format(rx.rep_min)}–${number.format(rx.rep_max)}`;
  const rounds = t.workout.simpleDose.replace("{sets}", number.format(rx.sets)).replace("{reps}", reps);
  return rx.weight_kg == null ? rounds : rounds + " " + t.workout.simpleWeight.replace("{weight}", number.format(rx.weight_kg));
}

// nnkienn: đổi bài không có mức mới, chỉ hiện quyết định và lý do của máy chủ
export function loadChangeText(t: InterfaceCopy, number: Intl.NumberFormat, change: components["schemas"]["LoadChange"]) {
  const { action, next } = change.decision;
  const before = doseText(t, number, change.previous);
  const label = t.workout.decisions[action];
  if (action === "swap") return label;
  if (action === "hold") return `${label} · ${before}`;
  return `${label} · ${before} → ${doseText(t, number, next)}`;
}
