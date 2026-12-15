import type { components } from "../api/generated";
import { doseText, formatPlanDate, loadChangeText, shiftCalendarDay } from "../plan-edits";
import { setList } from "../workout-clock";
import type { InterfaceCopy, Locale } from "./english";

type Schema = components["schemas"];

// nnkienn: một ký hiệu cho mỗi loại ngày, trạng thái do lịch tập trả về
const dayIcons = {
  done: "check", today: "workout", upcoming: "workout", rest: "moon",
  skipped: "pause", ended: "history", missed: "close",
} as const;

// nnkienn: nhãn ngắn, tên đọc và chú thích chung cho lịch web và ứng dụng
export function workoutCalendar(plan: Schema["Plan"], today: string | undefined, t: InterfaceCopy, locale: Locale, report?: Schema["ActivityReport"]) {
  const weekday = new Intl.DateTimeFormat(locale, { weekday: locale === "vi" ? "narrow" : "short", timeZone: "UTC" });
  const number = new Intl.DateTimeFormat(locale, { day: "numeric", timeZone: "UTC" });
  const legend = new Map<typeof dayIcons[keyof typeof dayIcons], string>();
  const days = Array.from({ length: 7 }, (_, offset) => {
    const day = shiftCalendarDay(plan.week_start, offset);
    const date = new Date(day + "T00:00:00Z");
    const session = plan.sessions.find(item => item.day === day);
    const status = session?.status ?? "rest";
    const icon = dayIcons[status];
    const label = status === "rest" ? t.planEdit.restLabel : status === "today" ? t.dashboard.weekPlanned
      : status === "missed" ? t.planEdit.missedDay : t.planEdit.sessionStatus[status];
    legend.set(icon, icon === "workout" ? t.dashboard.weekPlanned : label);
    const fullDate = formatPlanDate(day, locale);
    const heading = day === today || status === "today" ? t.dashboard.today + " · " + fullDate : fullDate;
    const logged = report?.days.find(entry => entry.day === day);
    const result = logged && (logged.completed_sets || logged.activity_minutes)
      ? [logged.completed_sets ? t.workout.completedSets.replace("{count}", logged.completed_sets.toLocaleString(locale)) : "",
        logged.activity_minutes ? t.freeActivity.summary.replace("{count}", logged.activity_minutes.toLocaleString(locale)) : ""]
        .filter(Boolean).join(" · ") : "";
    return { day, session, result, status, icon, label, heading, weekday: weekday.format(date), number: number.format(date) };
  });
  return { days, legend };
}

// nnkienn: cùng đơn vị trong buổi tập, lịch tuần và bản xem trước
export function doseLabel(t: InterfaceCopy, n: Intl.NumberFormat, target: Schema["Prescription"] | Schema["InitialLoadInput"], simple = false) {
  if ("hold_seconds" in target && target.hold_seconds) {
    return t.workout.timedDose.replace("{sets}", n.format(target.sets)).replace("{seconds}", n.format(target.hold_seconds));
  }
  return doseText(t, n, target, simple);
}

// nnkienn: hiển thị đúng quyết định theo giây của máy chủ
export function changeLabel(t: InterfaceCopy, n: Intl.NumberFormat, change: Schema["LoadChange"]) {
  const { action, next } = change.decision;
  if (!next.hold_seconds || action === "swap") return loadChangeText(t, n, change);
  const label = t.workout.decisions[action] + " · " + doseLabel(t, n, change.previous);
  return action === "hold" ? label : label + " → " + doseLabel(t, n, next);
}

// nnkienn: số thực tế cho kỷ lục và từng mốc trên biểu đồ
export function resultLabel(t: InterfaceCopy, n: Intl.NumberFormat, entry: Schema["PersonalRecord"] | Schema["ExercisePoint"] | Schema["SetLog"]) {
  if (entry.seconds != null) return t.workout.seconds.replace("{count}", n.format(entry.seconds));
  const weight = entry.weight_kg == null ? "" : t.planEdit.weightValue.replace("{weight}", n.format(entry.weight_kg)) + " × ";
  return weight + t.workout.recordReps.replace("{count}", n.format(entry.reps!));
}

// nnkienn: hiển thị lại đúng đơn vị của từng lượt
export function previousLabel(t: InterfaceCopy, n: Intl.NumberFormat, sets: Schema["SetLog"][]) {
  return sets[0]?.seconds ? sets.map(entry => resultLabel(t, n, entry)).join(" · ") : setList(t, n, sets);
}

// nnkienn: tổng kết dùng dữ liệu hai lượt tập theo giây đã được máy chủ so sánh
export function highlightLabel(t: InterfaceCopy, n: Intl.NumberFormat, result: Schema["WorkoutCompletion"], message: string) {
  const h = result.highlight;
  if (h.kind !== "beat_previous" || !h.sets?.[0]?.seconds || !h.previous_sets) return message;
  return t.workout.highlights.beat_previous.replace("{name}", h.name_vi ?? "") + " " +
    previousLabel(t, n, h.previous_sets) + " → " + previousLabel(t, n, h.sets);
}

// nnkienn: hai vòng dùng số liệu từ báo cáo, chỉ vẽ mục tiêu buổi khi có lịch
export function workoutWeekStats(report: Schema["ActivityReport"], planned: number | undefined, t: InterfaceCopy, locale: Locale) {
  const { current, previous } = report;
  const n = new Intl.NumberFormat(locale);
  const date = new Intl.DateTimeFormat(locale, { day: "2-digit", month: locale === "vi" ? "2-digit" : "short", timeZone: "UTC" });
  // nnkienn: mốc so sánh dừng ở cùng thứ trong cả hai tuần
  const range = (start: string, end: string) => date.format(new Date(start)) + " – " + date.format(new Date(end));
  const metrics = [
    { key: "completed_workouts", label: t.workout.weekSessions, total: planned, color: "primaryStrong" },
    { key: "active_days", label: t.workout.weekDays, total: 7, color: "waterStrong" },
    { key: "completed_sets", label: t.journal.reportSets, total: undefined, color: "primaryStrong" },
    { key: "activity_minutes", label: t.workout.weekOther, total: undefined, color: "waterStrong" },
  ] as const;
  return {
    range: range(current.start_day, current.end_day),
    periods: range(previous.start_day, previous.through_day) + " → " + range(current.start_day, current.through_day),
    rule: t.workout.activeRule.replace("{count}", n.format(report.goal_minutes)),
    partial: current.totals.partial_workouts ? t.workout.partial.replace("{count}", n.format(current.totals.partial_workouts)) : "",
    metrics: metrics.map(({ key, label, total, color }) => {
      const value = current.totals[key];
      const unit = key === "activity_minutes" ? " " + t.freeActivity.minuteUnit : "";
      return { key, label, color, value: n.format(value) + unit, previous: n.format(previous.totals[key]) + unit,
        denominator: total ? "/" + n.format(total) : "", fraction: total ? Math.min(value / total, 1) : undefined };
    }),
  };
}

// nnkienn: giữ số buổi và hiệp máy chủ đã ghi, ghép hoạt động tự ghi đúng ngày hồ sơ
export function activityHistory(report: Schema["ActivityReport"], entries: Schema["ActivityEntry"][] | undefined,
  t: InterfaceCopy, locale: Locale) {
  const copy = t.freeActivity;
  const n = new Intl.NumberFormat(locale);
  return [...report.days].reverse().filter(day => day.completed_workouts || day.completed_sets || day.activity_minutes)
    .map(day => ({
      day: day.day, date: formatPlanDate(day.day, locale),
      workout: day.completed_workouts || day.completed_sets ? [
        day.completed_workouts ? copy.sessionLog.replace("{count}", n.format(day.completed_workouts)) : t.journal.reportSets,
        copy.setsLog.replace("{count}", n.format(day.completed_sets)),
      ] : undefined,
      minutes: day.activity_minutes ? copy.minutes.replace("{count}", n.format(day.activity_minutes)) : "",
      activities: entries?.filter(entry => entry.day === day.day).map(entry => ({
        entry, name: entry.name ?? copy.kinds[entry.kind],
        duration: copy.minutes.replace("{count}", n.format(entry.minutes)),
        detail: [entry.intensity && copy.shortLevels[entry.intensity],
          entry.estimated_kcal != null && copy.estimate.replace("{count}", n.format(entry.estimated_kcal))].filter(Boolean).join(" · "),
      })),
    }));
}

// nnkienn: cùng trục theo ngày, không coi ngày chưa đến là ngày tập bằng không
export function activityChart(report: Schema["ActivityReport"], t: InterfaceCopy, locale: Locale) {
  const n = new Intl.NumberFormat(locale);
  const tick = new Intl.DateTimeFormat(locale, report.period === "week"
    ? { weekday: locale === "vi" ? "narrow" : "short", timeZone: "UTC" }
    : { day: "numeric", timeZone: "UTC" });
  const labels = report.days.map(point => ({
    day: point.day, date: formatPlanDate(point.day, locale), tick: tick.format(new Date(point.day)), point,
    summary: t.freeActivity.daySummary.replace("{workouts}", n.format(point.completed_workouts))
      .replace("{sets}", n.format(point.completed_sets)).replace("{minutes}", n.format(point.activity_minutes)),
  }));
  const rows = [
    ["completed_workouts", t.workout.weekSessions, "primary"],
    ["completed_sets", t.journal.reportSets, "primary"],
    ["activity_minutes", t.workout.weekOther, "water"],
  ] as const;
  const metrics = rows.map(([key, label, color]) => {
    const peak = Math.max(1, ...report.days.map(day => day[key]));
    // nnkienn: hiển thị cùng đơn vị ở bảng và từng ngày
    const value = (amount: number) => key === "activity_minutes" ? t.freeActivity.minutes.replace("{count}", n.format(amount)) : n.format(amount);
    const total = report.current.totals[key];
    return {
      key, color, label, total, chartLabel: t.workout.byDay[key],
      current: value(total), previous: value(report.previous.totals[key]),
      points: total && labels.length > 1 ? labels.map(({ point, ...label }) => ({
        ...label, amount: n.format(point[key]), value: value(point[key]), fraction: point[key] / peak,
      })) : [],
    };
  });
  return { metrics, hasActivity: metrics.some(item => item.total > 0), defaultIndex: metrics.findIndex(item => item.points.length > 0) };
}
