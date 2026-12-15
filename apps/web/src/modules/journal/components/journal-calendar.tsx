import { useState } from "react";
import { formatPlanDate, shiftCalendarDay } from "@nyxara-fit/shared";
import { NavIcon } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import "../journal-calendar.css";

// nnkienn: lịch tháng dùng chung cho Dinh dưỡng và Tiến độ, theo ngày của hồ sơ
export function JournalCalendar({ anchor, today, onSelect }: {
  anchor: string; today: string; onSelect: (day: string) => void;
}) {
  const { t, locale } = useFitCopy();
  const [month, setMonth] = useState(anchor);
  const first = new Date(month);
  first.setUTCDate(1);
  const start = first.toISOString().slice(0, 10);
  const next = new Date(first);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const after = next.toISOString().slice(0, 10);
  const count = new Date(shiftCalendarDay(after, -1)).getUTCDate();
  const offset = (first.getUTCDay() + 6) % 7;
  const weekday = new Intl.DateTimeFormat(locale, { weekday: locale === "vi" ? "narrow" : "short", timeZone: "UTC" });
  const monthLabel = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" });
  return <div className="fit-journal-calendar">
    <div className="fit-report-range">
      <button type="button" aria-label={t.workout.previousMonth} onClick={() => setMonth(shiftCalendarDay(start, -1))}>
        <NavIcon name="back" /></button>
      <strong aria-live="polite">{monthLabel.format(first)}</strong>
      {after <= today && <button type="button" aria-label={t.workout.nextMonth} onClick={() => setMonth(after)}>
        <NavIcon name="forward" /></button>}
    </div>
    <div className="fit-report-dates">
      {Array.from({ length: 7 }, (_, i) => <span key={i} aria-hidden="true">
        {weekday.format(new Date(shiftCalendarDay(start, i - offset)))}</span>)}
      {Array.from({ length: count }, (_, i) => {
        const day = shiftCalendarDay(start, i);
        if (day > today) return <span key={day} className="fit-future-day" aria-hidden="true">{i + 1}</span>;
        return <button type="button" key={day} style={i === 0 ? { gridColumnStart: offset + 1 } : undefined}
          aria-label={formatPlanDate(day, locale)} aria-pressed={day === anchor} aria-current={day === today ? "date" : undefined}
          onClick={() => onSelect(day)}>{i + 1}</button>;
      })}
    </div>
    {(anchor !== today || after <= today) && <button type="button" className="text-button"
      onClick={() => onSelect(today)}>{t.dashboard.today}</button>}
  </div>;
}
