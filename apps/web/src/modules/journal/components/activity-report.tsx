"use client";

import { useState, type FormEvent } from "react";
import { formatPlanDate, type components } from "@nyxara-fit/shared";
import { useActivityReport } from "../use-activity-report";
import { Loading, Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { WeeklyNutrition } from "./weekly-nutrition";

type Report = components["schemas"]["ActivityReport"];
const periods = ["day", "week", "month"] as const;

// nnkienn: dùng chung báo cáo chính chủ và báo cáo người thân theo dữ liệu đã phân quyền
export function ActivityReport({ profileId }: { profileId: string }) {
  const { t, locale } = useFitCopy();
  const copy = t.journal;
  const [filter, setFilter] = useState<{ period: Report["period"]; day?: string }>({ period: "week" });
  const { report, error, retry } = useActivityReport(profileId, filter.period, filter.day);
  const number = new Intl.NumberFormat(locale);

  // nnkienn: gửi khoảng lọc để backend quyết định biên kỳ và kỳ đối chiếu
  function select(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const period = periods.find(value => value === fields.get("period"));
    const day = String(fields.get("day")) || undefined;
    if (period === filter.period && day === filter.day) retry();
    else if (period) setFilter({ period, day });
  }

  // nnkienn: tách dữ liệu thiếu khỏi số không trong báo cáo
  function value(amount: number | null | undefined, suffix?: string) {
    if (amount == null) return copy.noValue;
    return suffix ? `${number.format(amount)} ${suffix}` : number.format(amount);
  }

  return <section className="flow">
    <form className="panel fit-journal-bar" onSubmit={select}>
      <label>{copy.period}<select name="period" defaultValue="week">{periods.map(item => <option key={item} value={item}>{copy[item]}</option>)}</select></label>
      <label>{copy.date}<input name="day" type="date" /></label>
      <button className="button">{copy.viewReport}</button>
    </form>
    {filter.period === "week" && <WeeklyNutrition key={profileId + (filter.day ?? "")} profileId={profileId} day={filter.day} />}
    {filter.period === "day" && report && <WeeklyNutrition key={report.current.through_day} profileId={profileId}
      day={report.current.through_day} dayOnly />}
    {error && <><Notice status="alert">{error}</Notice><button className="secondary" onClick={retry}>{t.retry}</button></>}
    {!report && !error && <Loading />}
    {report && <>
      <div className="fit-report-grid">
        {[report.current, report.previous].map((window, index) => <section className="panel flow" key={index}>
          <h2>{index === 0 ? copy.currentPeriod : copy.comparison}</h2>
          <p className="muted">{formatPlanDate(window.start_day, locale)} – {formatPlanDate(window.through_day, locale)}</p>
          <dl className="fit-report-values">
            <div><dt>{copy.workouts}</dt><dd>{value(window.totals.completed_workouts)}</dd></div>
            <div><dt>{copy.sets}</dt><dd>{value(window.totals.completed_sets)}</dd></div>
            <div><dt>{copy.painReports}</dt><dd>{value(window.totals.pain_reports)}</dd></div>
            <div><dt>{copy.weight}</dt><dd>{value(window.totals.last_weight_kg, copy.kg)}</dd></div>
            {window.totals.nutrition && <>
              <div><dt>{copy.consumed}</dt><dd>{value(window.totals.nutrition.consumed_calories, t.plan.calorieUnit)}</dd></div>
              <div><dt>{t.dashboard.water}</dt><dd>{value(window.totals.nutrition.water_ml, t.dashboard.milliliter)}</dd></div>
            </>}
          </dl>
        </section>)}
      </div>
      <section className="panel flow">
        <h2>{copy.data}</h2>
        {report.days.length === 0 && <p className="muted">{copy.noValue}</p>}
        {report.days.map(item => <details className="fit-report-day" key={item.day}>
          <summary>{formatPlanDate(item.day, locale)}</summary>
          <dl className="fit-report-values">
            <div><dt>{copy.workouts}</dt><dd>{value(item.completed_workouts)}</dd></div>
            <div><dt>{copy.sets}</dt><dd>{value(item.completed_sets)}</dd></div>
            <div><dt>{copy.painReports}</dt><dd>{value(item.pain_reports)}</dd></div>
            <div><dt>{copy.weight}</dt><dd>{value(item.weight_kg, copy.kg)}</dd></div>
            {item.nutrition && <>
              <div><dt>{copy.consumed}</dt><dd>{value(item.nutrition.consumed_calories, t.plan.calorieUnit)}</dd></div>
              <div><dt>{t.dashboard.water}</dt><dd>{value(item.nutrition.water_ml, t.dashboard.milliliter)}</dd></div>
            </>}
          </dl>
        </details>)}
      </section>
    </>}
  </section>;
}
