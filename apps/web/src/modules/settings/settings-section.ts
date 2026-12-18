import type { components } from "@nyxara-fit/shared";

type SectionKey = NonNullable<components["schemas"]["HealthStatus"]["available_settings_sections"]>[number];
type Health = Pick<components["schemas"]["HealthStatus"], "available_settings_sections" | "simple_settings_sections">;

// nnkienn: đọc thẳng danh sách mục cài đặt khả dụng từ HealthStatus của backend
export function settingsSections(status: Health, simple: boolean): Record<SectionKey, boolean> {
  const allowed = new Set<SectionKey>(
    (simple ? status.simple_settings_sections : status.available_settings_sections) ?? [],
  );
  return {
    general: allowed.has("general"),
    profile: allowed.has("profile"),
    screening: allowed.has("screening"),
    goal: allowed.has("goal"),
    notifications: allowed.has("notifications"),
    memory: allowed.has("memory"),
    data: allowed.has("data"),
    withdraw: allowed.has("withdraw"),
    billing: allowed.has("billing"),
  };
}

// nnkienn: chỉ mở mục đang khả dụng với hồ sơ hiện tại
export function settingsSection(requested: string | null, available: ReturnType<typeof settingsSections>) {
  return (Object.keys(available) as (keyof typeof available)[]).find(key => key === requested && available[key]);
}
