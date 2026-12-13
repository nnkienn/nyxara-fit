import { apiData, FitApiError, type createFitApi } from "./api/client";
import type { components } from "./api/generated";
import type { Locale } from "./copy/english";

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
    : preview.alternatives.map(item => ({ value: item.exercise_id, label: item.name_vi }));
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
