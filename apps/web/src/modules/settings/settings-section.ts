import type { components } from "@nyxara-fit/shared";

type Health = Pick<components["schemas"]["HealthStatus"], "stage" | "plan_status" | "choose_starting_goal">;

// nnkienn: dùng cùng điều kiện cho hàng cài đặt và liên kết mở thẳng
export function settingsSections(status: Health, simple: boolean) {
  const ready = status.stage === "ready";
  return {
    general: !simple,
    profile: ready && !simple,
    screening: ready && !simple && status.plan_status !== "needs_screening",
    goal: ready && !status.choose_starting_goal,
    notifications: ready,
    memory: ready,
    data: true,
    withdraw: true,
    billing: simple,
  };
}

// nnkienn: chỉ mở mục đang khả dụng với hồ sơ hiện tại
export function settingsSection(requested: string | null, available: ReturnType<typeof settingsSections>) {
  return (Object.keys(available) as (keyof typeof available)[]).find(key => key === requested && available[key]);
}
