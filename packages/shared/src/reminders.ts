import type { components } from "./api/generated";
import type { InterfaceCopy, Locale } from "./copy/english";

export type ReminderForm = components["schemas"]["ReminderForm"];
export type ReminderView = components["schemas"]["ReminderView"];
export type ReminderAction = Exclude<components["schemas"]["ReminderChange"]["action"], "sync" | "enable_local"> | "enable";

// nnkienn: lấy các trường chỉnh sửa từ hợp đồng OpenAPI của hồ sơ
export function reminderForm(view: ReminderView, locale: Locale): ReminderForm {
  return {
    preferred_time: view.preferred_time ?? "", locale, weekdays: view.options.weekdays,
    stories: view.options.stories, quiet_start: view.options.quiet_start,
    quiet_end: view.options.quiet_end,
  };
}

// nnkienn: kiểm tra đầu vào trước khi hỏi quyền thiết bị
export function validReminder(form: ReminderForm) {
  const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
  return form.weekdays.length > 0 && clock.test(form.preferred_time) &&
    (form.quiet_start === null && form.quiet_end === null ||
      form.quiet_start !== form.quiet_end && clock.test(form.quiet_start ?? "") && clock.test(form.quiet_end ?? ""));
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
