"use client";

import { activityChart, resultLabel } from "../../../../../../packages/shared/src/copy/workout";
import { useEffect, useRef, useState } from "react";
import { formatPlanDate, nutritionDayLabel, progressView, shiftCalendarDay, type components } from "@nyxara-fit/shared";
import { Loading, NavIcon, Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { Link, useRouter } from "@/i18n/navigation";
import { useActivityReport } from "../use-activity-report";
import { WeeklyGarden } from "@/modules/today/components/habit-tree";
import { CalorieChart, DayNutritionNotice, WorkoutStreak } from "./weekly-nutrition";
import { JournalCalendar } from "./journal-calendar";
import { WeeklyShare } from "./weekly-share";
import "../reports.css";

type Report = components["schemas"]["ActivityReport"];
const periods = ["day", "week", "month"] as const;

// nnkienn: giữ chỗ cho bộ lọc, biểu đồ vận động và dinh dưỡng khi chờ dữ liệu
export function ReportLoading({ chart = true }: { chart?: boolean }) {
  return <>
    <div className="panel fit-report-filter-loading"><Loading lines={1} /></div>
    <div className="panel"><Loading lines={5} /></div>
    {chart && <div className="fit-report-grid" aria-hidden="true">
      <div className="panel fit-calories"><Loading lines={5} /></div>
      <div className="panel"><Loading lines={5} /></div>
    </div>}
  </>;
}

// nnkienn: dùng chung báo cáo chính chủ và báo cáo người thân theo dữ liệu đã phân quyền
export function ActivityReport({ profileId, query, initialDay }: {
  profileId: string; query?: URLSearchParams; initialDay?: string;
}) {
  const { t } = useFitCopy();
  const router = useRouter();
  const [{ period, day }, setFilter] = useState(() => ({
    period: periods.find(item => item === query?.get("period")) ?? "week",
    day: initialDay,
  }));
  const weekly = !!query && period === "week";
  const { report, summary, error, retry } = useActivityReport(profileId, weekly ? "weekly-summary" : period, day);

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

  return <section className="flow fit-report">
    {report && anchor && <ReportPeriod report={report} anchor={anchor} select={select} />}
    {error && day && <button className="text-button" onClick={() => select(period)}>{t.dashboard.today}</button>}
    {error && <><Notice status="alert">{error}</Notice>
      <button className="secondary" onClick={retry}>{t.retry}</button></>}
    {!report && !error && <ReportLoading chart={period !== "day"} />}
    {weekly && summary && <WeeklyGarden summary={summary} />}
    {report && <ReportContent report={report} summary={summary} personal={!!query} />}
  </section>;
}

// nnkienn: lịch nằm trong thẻ báo cáo, chỉ cho chọn đến hôm nay theo múi giờ hồ sơ
function ReportPeriod({ report, anchor, select }: {
  report: Report; anchor: string; select: (period: Report["period"], day: string) => void;
}) {
  const { t, locale } = useFitCopy();
  const { period, current, previous, today } = report;
  const toggle = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const monthLabel = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" });
  const date = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const label = period === "month" ? monthLabel.format(new Date(current.start_day))
    : date.formatRange(new Date(current.start_day), new Date(current.end_day));

  // nnkienn: đóng lịch cả khi chọn lại cùng ngày
  function close() {
    setOpen(false);
    toggle.current?.focus();
  }

  return <div className="panel fit-report-picker" onKeyDown={event => { if (event.key === "Escape") close(); }}>
    <div className="fit-report-range">
      {!open && <button type="button" aria-label={t.journal.comparison} onClick={() => select(period, previous.through_day)}>
        <NavIcon name="back" /></button>}
      <button type="button" ref={toggle} aria-expanded={open} aria-label={t.journal.chooseDate + ", " + label}
        onClick={() => open ? close() : setOpen(true)}>
        <span>{period !== "month" && t.journal[period] + " · "}{label}</span><NavIcon name="chevronDown" />
      </button>
      {!open && current.end_day < today && <button type="button" aria-label={t.journal.nextPeriod}
        onClick={() => select(period, shiftCalendarDay(current.end_day, 1))}><NavIcon name="forward" /></button>}
    </div>
    {open && <div className="fit-report-calendar">
      <div role="group" aria-label={t.journal.period} className="fit-report-periods">
        {periods.map(item => <button key={item} type="button" className="segment-button" aria-pressed={item === period}
          onClick={() => { close(); select(item, anchor); }}>{t.journal[item]}</button>)}
      </div>
      <JournalCalendar anchor={anchor} today={today} onSelect={day => { close(); select(period, day); }} />
    </div>}
  </div>;
}

// nnkienn: so sánh cùng kỳ và chỉ mở biểu đồ cho chỉ số có dữ liệu
function ActivityTrend({ report }: { report: Report }) {
  const { t, locale } = useFitCopy();
  const [index, setIndex] = useState<number>();
  const [picked, setPicked] = useState<string>();
  const { metrics, hasActivity, defaultIndex } = activityChart(report, t, locale);
  if (!hasActivity) return <section className="fit-activity-empty">
    <p>{t.workout.emptyActivity}</p>
    <Link href="/app/workout">{t.workout.viewWorkout}<NavIcon name="forward" /></Link>
  </section>;
  const metric = metrics[index ?? defaultIndex];
  const day = metric?.points.find(point => picked ? point.day === picked : point.fraction > 0);
  const { totals } = report.current;
  const date = new Intl.DateTimeFormat(locale, { day: "numeric", month: "numeric", timeZone: "UTC" });
  return <section className="fit-activity-trend" data-color={metric?.color}>
    <div className="fit-trend-table">
      <div className="fit-trend-row fit-trend-head">
        <span />
        {[report.current, report.previous].map((range, i) => <span key={range.start_day}>
          {i ? t.journal.comparison : t.workout.periodTotals}
          <small>{date.formatRange(new Date(range.start_day), new Date(range.through_day))}</small>
        </span>)}
      </div>
      {metrics.map((item, i) => {
        const row = <><span>{item.label}</span><strong>{item.current}</strong><span>{item.previous}</span></>;
        return item.points.length ? <button key={item.key} type="button" className="fit-trend-row"
          aria-expanded={item === metric}
          aria-label={[item.label, t.workout.periodTotals, item.current, t.journal.comparison, item.previous].join(", ")}
          onClick={() => setIndex(item === metric ? -1 : i)}>
          {row}<NavIcon name="chevronDown" />
        </button> : <div className="fit-trend-row" key={item.key}>{row}</div>;
      })}
    </div>
    {!!totals.partial_workouts && <p>{t.workout.partial.replace("{count}", totals.partial_workouts.toLocaleString(locale))}</p>}
    {metric && <>
      <strong className="fit-trend-label">{metric.chartLabel}</strong>
      <div className="fit-trend-bars" role="group" aria-label={metric.chartLabel}>
        {metric.points.map(point => <button key={point.day} type="button"
          aria-pressed={day?.day === point.day} aria-label={point.date + ", " + point.value}
          onClick={() => setPicked(point.day)}>
          <span>{point.amount}</span>
          <i><b style={{ height: point.fraction * 100 + "%" }} /></i>
          <span>{point.tick}</span>
        </button>)}
      </div>
      {day && <div className="fit-trend-day" aria-live="polite">
        <strong>{day.date}</strong><span>{day.summary}</span>
      </div>}
    </>}
  </section>;
}

// nnkienn: kết quả kỳ và chi tiết từng ngày, giữ dữ liệu riêng của chính chủ ngoài báo cáo người thân
function ReportContent({ report, summary, personal }: {
  report: Report; summary?: components["schemas"]["WeeklySummary"]; personal: boolean;
}) {
  const { t, locale } = useFitCopy();
  const copy = t.journal;
  const number = new Intl.NumberFormat(locale);
  const { current: { totals }, previous, period } = report;
  const view = progressView(report, t, locale, summary);
  const pain = totals.days_with_pain > 0 || (totals.pain_reports ?? 0) > 0;

  // nnkienn: tách dữ liệu thiếu khỏi số không trong báo cáo
  function value(amount: number | null | undefined, suffix?: string) {
    if (amount == null) return copy.noValue;
    return suffix ? `${number.format(amount)} ${suffix}` : number.format(amount);
  }

  if (personal && view.empty) {
    return <div className="panel flow"><p>{copy.emptyReport}</p>
      <div className="actions"><Link href="/app/workout">{t.workout.viewWorkout}</Link>
        <Link href="/app/journal">{t.coach.openJournal}</Link></div></div>;
  }

  return <>
    {personal ? <div className="fit-progress-sections">
      <details className="panel fit-progress-section">
        <summary><NavIcon name="workout" /><span><strong>{t.workout.trend}</strong>{view.movement}</span><NavIcon name="chevronDown" /></summary>
        <div className="flow">
          {period !== "day" && <div className="actions">
            {totals.active_days > 0 && <span className="fit-tag">{t.workout.activeCount.replace("{count}", number.format(totals.active_days))}</span>}
            {summary && <WorkoutStreak weeks={summary.workout_streak_weeks} />}
          </div>}
          <ActivityTrend report={report} />
        </div>
      </details>
      <details className="panel fit-progress-section">
        <summary><NavIcon name="meal" /><span><strong>{copy.title}</strong>{view.intake}</span><NavIcon name="chevronDown" /></summary>
        <div className="flow">
          <dl className="fit-report-values">
            {view.food.map(([label, amount]) => <div key={label}><dt>{label}</dt><dd>{amount}</dd></div>)}
          </dl>
          {summary?.nutrition?.days.map(point => point.status === "possibly_underlogged" &&
            <Notice key={point.day}>{nutritionDayLabel(point, t, locale)}</Notice>)}
          {period !== "day" && report.days.length > 1 && !!totals.nutrition?.confirmed_meals &&
            <CalorieChart report={report} nutrition={summary?.nutrition} />}
          <Link href="/app/journal">{t.coach.openJournal}</Link>
        </div>
      </details>
      <details className="panel fit-progress-section">
        <summary><NavIcon name="weight" /><span><strong>{copy.weight}</strong>{view.latest}</span><NavIcon name="chevronDown" /></summary>
        <div className="flow">
          <dl className="fit-report-values">
            {view.weight.map(([label, amount]) => <div key={label}><dt>{label}</dt><dd>{amount}</dd></div>)}
          </dl>
          {view.weights.length > 1 && <>
            <svg className="fit-weight-chart" viewBox="0 0 300 80" aria-hidden="true">
              <polyline points={view.weights.map(({ x, y }) => x + "," + y).join(" ")} fill="none" stroke="currentColor" strokeWidth="2.5" />
              {view.weights.map(point => <circle key={point.day} cx={point.x} cy={point.y} r="3" fill="currentColor" />)}
            </svg>
            <dl className="fit-report-values" aria-label={copy.weightLog}>
              {view.weights.map(point => <div key={point.day}><dt>{point.label}</dt><dd>{point.value}</dd></div>)}
            </dl>
          </>}
          <Link href="/app/journal#weight-entry">{t.dashboard.logWeight}</Link>
        </div>
      </details>
    </div> : <div className="fit-report-grid">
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
        <strong>{record.name_vi}</strong> · {resultLabel(t, number, record)}
      </p>)}
    </section>}
    {personal && pain && <p className="fit-report-pain">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <circle cx="12" cy="12" r="9" /><path d="M12 6v8m0 2v2" />
      </svg>
      {copy.painDays}: {value(totals.days_with_pain)} · {copy.painReports}: {value(totals.pain_reports)}
    </p>}
    {personal && period === "day" && <DayNutritionNotice profileId={report.profile_id} day={report.current.through_day} />}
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
    {personal && summary && <WeeklyShare key={report.current.start_day} day={report.current.start_day} />}
  </>;
}
