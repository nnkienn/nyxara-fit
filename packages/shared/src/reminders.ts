import type { components } from "./api/generated";
import type { InterfaceCopy, Locale } from "./copy/english";

export type ReminderForm = components["schemas"]["ReminderForm"];
export type ReminderView = components["schemas"]["ReminderView"];
export type InboxItem = components["schemas"]["InboxItem"];
export type ReminderAction = Exclude<components["schemas"]["ReminderChange"]["action"], "sync" | "enable_local"> | "enable";

// nnkienn: lấy các trường chỉnh sửa từ hợp đồng OpenAPI của hồ sơ
export function reminderForm(view: ReminderView, locale: Locale): ReminderForm {
  return {
    preferred_time: view.preferred_time ?? "", locale, weekdays: view.options.weekdays,
    stories: view.options.stories, quiet_start: view.options.quiet_start,
    quiet_end: view.options.quiet_end,
    daily_checkin: view.options.daily_checkin ?? true,
    daily_checkin_time: view.options.daily_checkin_time ?? "20:30",
  };
}

export const reminderQuickTimes = ["06:30", "12:00", "18:00", "20:00"] as const;
export const checkinQuickTimes = ["19:30", "20:30", "21:00", "21:30"] as const;
export const reminderHours = Array.from({ length: 24 }, (_, hour) => hour);
export const reminderMinutes = Array.from({ length: 12 }, (_, index) => index * 5);

// nnkienn: tách chuỗi giờ HH:MM hợp lệ, rơi về mốc mặc định nếu chưa chọn
export function parseClock(value: string | null | undefined, fallback = "18:00"): { hour: number; minute: number } {
  const clock = /^([01]\d|2[0-3]):([0-5]\d)$/;
  const matched = clock.exec(value ?? "") ?? clock.exec(fallback);
  return {
    hour: Number(matched?.[1] ?? 18),
    minute: Number(matched?.[2] ?? 0),
  };
}

// nnkienn: định dạng giờ 24h hai chữ số cho đồng bộ Web và Mobile
export function formatClock(hour: number, minute: number): string {
  const safeHour = ((Math.trunc(hour) % 24) + 24) % 24;
  const safeMinute = ((Math.trunc(minute) % 60) + 60) % 60;
  return `${String(safeHour).padStart(2, "0")}:${String(safeMinute).padStart(2, "0")}`;
}

// nnkienn: tăng hoặc giảm phút theo vòng tròn 24 giờ
export function stepClockMinute(hour: number, minute: number, delta: number): { hour: number; minute: number } {
  const total = (((hour * 60 + minute + delta) % 1440) + 1440) % 1440;
  return { hour: Math.floor(total / 60), minute: total % 60 };
}

// nnkienn: kiểm tra đầu vào trước khi hỏi quyền thiết bị
export function validReminder(form: ReminderForm) {
  const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
  const checkinValid = !form.daily_checkin || clock.test(form.daily_checkin_time ?? "");
  return form.weekdays.length > 0 && clock.test(form.preferred_time) && checkinValid &&
    (form.quiet_start === null && form.quiet_end === null ||
      form.quiet_start !== form.quiet_end && clock.test(form.quiet_start ?? "") && clock.test(form.quiet_end ?? ""));
}

// nnkienn: đối chiếu biểu mẫu hiện tại với cấu hình đang lưu trên máy chủ
export function reminderFormChanged(view: ReminderView, form: ReminderForm): boolean {
  const savedDays = [...new Set(view.options.weekdays)].sort((a, b) => a - b);
  const nextDays = [...new Set(form.weekdays)].sort((a, b) => a - b);
  return (view.preferred_time ?? "") !== form.preferred_time
    || view.options.stories !== form.stories
    || (view.options.daily_checkin ?? true) !== (form.daily_checkin ?? true)
    || (view.options.daily_checkin_time ?? "20:30") !== (form.daily_checkin_time ?? "20:30")
    || view.options.quiet_start !== form.quiet_start
    || view.options.quiet_end !== form.quiet_end
    || savedDays.length !== nextDays.length
    || savedDays.some((day, index) => day !== nextDays[index]);
}

// nnkienn: kiểm tra một mốc giờ HH:MM có rơi vào khung giờ yên tĩnh hay không
function clockInQuietHours(targetClock: string | null | undefined, quietStart: string | null, quietEnd: string | null): boolean {
  const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!targetClock || !quietStart || !quietEnd || quietStart === quietEnd) return false;
  if (!clock.test(targetClock) || !clock.test(quietStart) || !clock.test(quietEnd)) return false;
  const toMinutes = (value: string) => {
    const [hours, minutes] = value.split(":").map(Number);
    return hours * 60 + minutes;
  };
  const target = toMinutes(targetClock);
  const start = toMinutes(quietStart);
  const end = toMinutes(quietEnd);
  return start < end ? target >= start && target < end : target >= start || target < end;
}

// nnkienn: cảnh báo sớm khi giờ nhắc tập đang chọn rơi vào khung giờ yên tĩnh
export function reminderInQuietHours(form: ReminderForm): boolean {
  return clockInQuietHours(form.preferred_time, form.quiet_start, form.quiet_end);
}

// nnkienn: cảnh báo sớm khi giờ hỏi thăm cuối ngày nằm trong khung giờ yên tĩnh
export function checkinInQuietHours(form: ReminderForm): boolean {
  if (!form.daily_checkin) return false;
  return clockInQuietHours(form.daily_checkin_time, form.quiet_start, form.quiet_end);
}

// nnkienn: trạng thái do máy chủ chọn, chỉ định dạng ngày giờ theo ngôn ngữ
export function reminderSummary(view: ReminderView, locale: Locale, copy: InterfaceCopy["settings"]["reminders"]) {
  const format = new Intl.DateTimeFormat(locale, {
    weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: view.timezone,
  });
  return [
    view.enabled && [copy.selected, view.this_device ? copy.here : view.selected_device].join(" · "),
    view.paused_until ? [copy.status.paused, format.format(new Date(view.paused_until))].join(" ") : copy.status[view.reason],
    view.next_reminder && [copy.next, format.format(new Date(view.next_reminder.at))].join(" · "),
    view.remaining > 0 && [copy.remaining, view.remaining].join(" · "),
  ].filter(Boolean).join("\n");
}

// nnkienn: cùng lựa chọn tạm dừng, tiếp tục và tắt cho cả hai nền tảng
export function reminderActions(view: ReminderView): ReminderAction[] {
  const choices: ReminderAction[] = view.this_device ? ["save"] : ["enable"];
  if (view.enabled) {
    if (view.paused_until) choices.push("resume");
    else choices.push("tomorrow", "week");
    if (view.this_device) choices.push("disable_device");
    choices.push("disable_all");
  }
  return choices;
}
