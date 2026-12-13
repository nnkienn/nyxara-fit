"use client";

import { useEffect, useState } from "react";
import { formatPlanDate, shiftCalendarDay, type components } from "@nyxara-fit/shared";
import { Loading, NavIcon, Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { Link, useRouter } from "@/i18n/navigation";
import { WorkoutWeekDots } from "@/modules/workout/components/workout-week-dots";
import { useActivityReport, useWorkoutGoal, weekProgressText } from "../use-activity-report";
import { CalorieChart, DayNutritionNotice, WeeklyNutrition } from "./weekly-nutrition";
import { WeeklyShare } from "./weekly-share";
import "../reports.css";

type Report = components["schemas"]["ActivityReport"];
const periods = ["day", "week", "month"] as const;

// nnkienn: giữ chỗ cho bộ lọc, bốn chỉ số và biểu đồ khi chờ dữ liệu
export function ReportLoading({ filters = true, chart = true }: { filters?: boolean; chart?: boolean }) {
  return <>
    {filters && <div className="panel fit-report-filter-loading"><Loading lines={1} /></div>}
    <div className="fit-report-kpis">
      {[0, 1, 2, 3].map(key => <div className="panel" aria-hidden={key !== 0} key={key}><Loading /></div>)}
    </div>
    {chart && <div className="fit-report-grid" aria-hidden="true">
      <div className="panel fit-calories"><Loading lines={5} /></div>
      <div className="panel"><Loading lines={5} /></div>
    </div>}
  </>;
}

// nnkienn: dùng chung báo cáo chính chủ và báo cáo người thân theo dữ liệu đã phân quyền
export function ActivityReport({ profileId, query }: { profileId: string; query?: URLSearchParams }) {
  const { t, locale } = useFitCopy();
  const copy = t.journal;
  const router = useRouter();
  const [{ period, day }, setFilter] = useState(() => ({
    period: periods.find(item => item === query?.get("period")) ?? "week",
    day: query?.get("day") || undefined,
  }));
  const weekly = !!query && period === "week";
  const { report, summary, error, retry } = useActivityReport(profileId, weekly ? "weekly-summary" : period, day);
  const goal = useWorkoutGoal(weekly ? profileId : undefined);

  const date = new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
  const anchor = day ?? report?.current.through_day;

  // nnkienn: cố định ngày của máy chủ cho cả đường dẫn cũ chưa có bộ lọc
  useEffect(() => {
    if (!query || !anchor || (query.get("period") === period && query.get("day") === anchor)) return;
    router.replace({ pathname: "/app/reports", query: { period, day: anchor } }, { scroll: false });
  }, [anchor, period, query, router]);

  // nnkienn: các mốc kỳ đều dựa trên lịch hồ sơ trong phản hồi
  function select(nextPeriod: Report["period"], nextDay?: string) {
    if (nextPeriod !== period || nextDay !== anchor) setFilter({ period: nextPeriod, day: nextDay });
  }

  const current = report?.current;
  const failure = error || goal.error;
  return <section className="flow fit-report">
    <div className="panel fit-journal-bar">
      <div className="fit-report-periods" role="group" aria-label={copy.period}>
        {periods.map(item => <button key={item} type="button" className="segment-button" aria-pressed={period === item}
          onClick={() => select(item, anchor)}>{copy[item]}</button>)}
      </div>
      <div className="fit-report-range">
        <button className="icon-button" type="button" aria-label={copy.comparison} disabled={!report}
          onClick={() => select(period, report?.previous.through_day)}><NavIcon name="back" /></button>
        <strong aria-live="polite">{current && <>
          <time dateTime={current.start_day}>{date.format(new Date(current.start_day))}</time>
          {current.end_day !== current.start_day && <> – <time dateTime={current.end_day}>{date.format(new Date(current.end_day))}</time></>}
        </>}</strong>
        <button className="icon-button" type="button" aria-label={copy.nextPeriod}
          disabled={!current || current.through_day < current.end_day}
          onClick={() => current && select(period, shiftCalendarDay(current.end_day, 1))}><NavIcon name="forward" /></button>
      </div>
      <label>{copy.chooseDate}<input type="date" value={anchor ?? ""}
        onChange={event => select(period, event.target.value || undefined)} /></label>
    </div>
    {failure && <><Notice status="alert">{failure}</Notice>
      <button className="secondary" onClick={() => { if (error) retry(); if (goal.error) goal.retry(); }}>{t.retry}</button></>}
    {!report && !error && <ReportLoading filters={false} chart={period !== "day"} />}
    {weekly && summary && <WeeklyShare key={summary.report.current.start_day} day={summary.report.current.start_day} />}
    {report && <ReportContent report={report} summary={summary} goal={weekly ? goal.goal : undefined} personal={!!query} />}
  </section>;
}

// nnkienn: kết quả kỳ và chi tiết từng ngày, giữ dữ liệu riêng của chính chủ ngoài báo cáo người thân
function ReportContent({ report, summary, goal, personal }: {
  report: Report; summary?: components["schemas"]["WeeklySummary"]; goal?: number | null; personal: boolean;
}) {
  const { t, locale } = useFitCopy();
  const copy = t.journal;
  const number = new Intl.NumberFormat(locale);
  const { current: { totals }, previous, period } = report;
  const prior = previous.totals;
  const pain = totals.days_with_pain > 0 || (totals.pain_reports ?? 0) > 0;

  // nnkienn: tách dữ liệu thiếu khỏi số không trong báo cáo
  function value(amount: number | null | undefined, suffix?: string) {
    if (amount == null) return copy.noValue;
    return suffix ? `${number.format(amount)} ${suffix}` : number.format(amount);
  }

  if (personal && !pain && !totals.activity_minutes && !totals.completed_workouts && !totals.completed_sets && !totals.weigh_ins &&
      !totals.nutrition?.confirmed_meals && !totals.nutrition?.water_entries) {
    return <div className="panel flow"><p>{copy.emptyReport}</p>
      <Link className="secondary" href="/app/journal">{t.coach.openJournal}</Link></div>;
  }

  const progress = weekProgressText(t.dashboard.weekTotal, locale, report, goal);
  const change = totals.weight_change_kg;
  const signed = new Intl.NumberFormat(locale, { signDisplay: "exceptZero" });
  const kpis = [
    [copy.reportWorkouts, progress ?? value(totals.completed_workouts), value(prior.completed_workouts), "workout"],
    [copy.reportSets, value(totals.completed_sets), value(prior.completed_sets), "check"],
    [t.dashboard.water, value(totals.nutrition?.water_ml, t.dashboard.milliliter),
      value(prior.nutrition?.water_ml, t.dashboard.milliliter), "water"],
    [copy.weight, value(totals.last_weight_kg, copy.kg), value(prior.last_weight_kg, copy.kg), "weight"],
  ] as const;
  const chart = personal && (period === "month" || !!summary?.nutrition);
  return <>
    {personal ? <dl className="fit-report-kpis">
      {kpis.map(([label, amount, before, icon]) => <div className="panel" key={icon} data-metric={icon}>
        <dt><NavIcon name={icon} />{label}</dt>
        <dd className="fit-number">{amount}</dd>
        {icon === "workout" && !summary && <dd>{t.freeActivity.days} · {value(totals.active_days)}</dd>}
        {icon === "workout" && !summary && <dd>{t.freeActivity.summary.replace("{count}", value(totals.activity_minutes))}</dd>}
        {icon === "workout" && goal != null && <dd><WorkoutWeekDots completed={totals.completed_workouts} goal={goal} /></dd>}
        {icon === "weight" && totals.last_weight_kg != null && <dd>
          {copy.sinceStart.replace("{amount}", change == null ? copy.noValue : `${signed.format(change)} ${copy.kg}`)}
        </dd>}
        <dd>{copy.comparison}: {before}</dd>
      </div>)}
    </dl> : <div className="fit-report-grid">
      {[report.current, previous].map((window, index) => <section className="panel flow" key={window.start_day}>
        <h2>{index === 0 ? copy.currentPeriod : copy.comparison}</h2>
        <p className="muted">{formatPlanDate(window.start_day, locale)} – {formatPlanDate(window.through_day, locale)}</p>
        <dl className="fit-report-values">
          <div><dt>{t.freeActivity.days}</dt><dd>{value(window.totals.active_days)}</dd></div>
          <div><dt>{copy.workouts}</dt><dd>{value(window.totals.completed_workouts)}</dd></div>
          <div><dt>{copy.sets}</dt><dd>{value(window.totals.completed_sets)}</dd></div>
          <div><dt>{t.freeActivity.label}</dt><dd>{t.freeActivity.minutes.replace("{count}", value(window.totals.activity_minutes))}</dd></div>
          <div><dt>{copy.painReports}</dt><dd>{value(window.totals.pain_reports)}</dd></div>
          <div><dt>{copy.weight}</dt><dd>{value(window.totals.last_weight_kg, copy.kg)}</dd></div>
        </dl>
      </section>)}
    </div>}
    {report.new_records.length > 0 && <section className="panel flow">
      <h2>{t.workout.newRecords}</h2>
      {report.new_records.map(record => <p key={record.exercise_id}>
        <strong>{record.name_vi}</strong> · {record.weight_kg != null &&
          t.planEdit.weightValue.replace("{weight}", number.format(record.weight_kg)) + " × "}
        {t.workout.recordReps.replace("{count}", number.format(record.reps))}
      </p>)}
    </section>}
    {personal && pain && <p className="fit-report-pain">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <circle cx="12" cy="12" r="9" /><path d="M12 6v8m0 2v2" />
      </svg>
      {copy.painDays}: {value(totals.days_with_pain)} · {copy.painReports}: {value(totals.pain_reports)}
    </p>}
    {personal && period === "day" && <DayNutritionNotice profileId={report.profile_id} day={report.current.through_day} />}
    <div className={chart || summary ? "fit-report-grid" : "flow"}>
      {(chart || summary) && <div className="flow">
        {chart && <CalorieChart report={report} nutrition={summary?.nutrition} />}
        {summary && <WeeklyNutrition summary={summary} />}
      </div>}
      <section className="panel flow fit-report-days">
        <h2>{copy.data}</h2>
        {!report.days.length && <p className="muted">{copy.noValue}</p>}
        {[...report.days].reverse().map(item => <details className="fit-report-day" key={item.day}>
          <summary>
            <time dateTime={item.day}>{formatPlanDate(item.day, locale)}</time>
            {item.completed_workouts > 0 && <span className="fit-tag">{t.planEdit.sessionStatus.done}</span>}
            {item.had_pain && <span className="fit-tag fit-report-pain">{copy.hadPain}</span>}
            {item.nutrition && <span className="fit-report-intake">{value(item.nutrition.consumed_calories, t.plan.calorieUnit)}</span>}
            <NavIcon name="chevronDown" />
          </summary>
          <dl className="fit-report-values">
            <div><dt>{copy.workouts}</dt><dd>{value(item.completed_workouts)}</dd></div>
            <div><dt>{copy.sets}</dt><dd>{value(item.completed_sets)}</dd></div>
            <div><dt>{t.freeActivity.label}</dt><dd>{t.freeActivity.minutes.replace("{count}", value(item.activity_minutes))}</dd></div>
            <div><dt>{copy.painReports}</dt><dd>{value(item.pain_reports)}</dd></div>
            <div><dt>{copy.weight}</dt><dd>{value(item.weight_kg, copy.kg)}</dd></div>
            {item.nutrition && <>
              <div><dt>{copy.consumed}</dt><dd>{value(item.nutrition.consumed_calories, t.plan.calorieUnit)}</dd></div>
              <div><dt>{t.dashboard.water}</dt><dd>{value(item.nutrition.water_ml, t.dashboard.milliliter)}</dd></div>
            </>}
          </dl>
        </details>)}
      </section>
    </div>
  </>;
}
