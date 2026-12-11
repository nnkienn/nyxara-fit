"use client";

import { useFitCopy } from "@/i18n/copy";
import { Link } from "@/i18n/navigation";
import { useCallback,useEffect,useRef,useState } from "react";
import { apiData,formatPlanDate,todayAction,todayBriefText,waterProgressData,type components } from "@nyxara-fit/shared";
import { browserApi,errorText } from "@/client/api";
import { WeekPlan } from "@/modules/workout/components/week-plan";
import { WorkoutWeekDots } from "@/modules/workout/components/workout-week-dots";
import { NavIcon,Notice } from "@/components/layout/shell";
import { useActivityReport,weekProgressText } from "@/modules/journal/use-activity-report";
import { useTodayWorkout } from "@/modules/workout/use-today-workout";
import { NutritionSummary } from "@/modules/journal/components/nutrition-summary";
import { WeightJournal } from "@/modules/journal/components/weight-journal";
import { HabitTreeCard, useHabitTree } from "./habit-tree";
import "@/modules/journal/nutrition.css";

type Plan = components["schemas"]["Plan"];
type DailyMeals = components["schemas"]["DailyMeals"];

// nnkienn: tổng quan trực quan và ghi nhanh nước uống theo ngày của máy chủ
export function Dashboard({ plan, profileId, goal, caution, error, onPlanChange }: {
  plan: Plan; profileId: string; goal?: number; caution?: string; error?: string; onPlanChange: (plan: Plan | null) => void;
}) {
  const { t, locale } = useFitCopy();
  const [nutrition, setNutrition] = useState<DailyMeals>();
  const [brief, setBrief] = useState<components["schemas"]["TodayBrief"]>();
  const [water, setWater] = useState<components["schemas"]["WaterDay"]>();
  const [waterError, setWaterError] = useState("");
  const [targetError, setTargetError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [savingWater, setSavingWater] = useState(false);
  const [waterSaveError, setWaterSaveError] = useState("");
  const [waterSaved, setWaterSaved] = useState(false);
  const pendingWater = useRef<{ id: string; day: string }>(undefined);
  const number = new Intl.NumberFormat(locale);

  const { today, error: workoutError } = useTodayWorkout(attempt, plan.revision);
  const { report, error: reportError, retry: retryReport } = useActivityReport(profileId, "week", undefined, plan.revision);
  const habit = useHabitTree(`${water?.total_ml}:${nutrition?.day}:${today?.status}:${attempt}`);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setTargetError("");
    void browserApi.GET("/meals/today", { params: { query: { limit: 1 } }, signal })
      .then(apiData).then(goals => {
        if (!signal.aborted) setNutrition(goals);
      }).catch((failure: unknown) => {
        if (!signal.aborted) setTargetError(errorText(failure, t.setup.targetError, t.offline));
      });
    return () => controller.abort();
  }, [attempt, profileId, plan.revision, t.setup.targetError, t.offline]);

  // nnkienn: tóm tắt cá nhân chỉ làm giàu phần đầu, lỗi tải thì giữ tiêu đề Hôm nay và các thẻ số liệu riêng
  useEffect(() => {
    const controller = new AbortController();
    void browserApi.GET("/profiles/me/today", { signal: controller.signal }).then(apiData)
      .then(result => { if (!controller.signal.aborted) setBrief(result); }, () => undefined);
    return () => controller.abort();
  }, [attempt, profileId, plan.revision]);

  // nnkienn: lấy tổng nước chính thức sau khi tải hoặc ghi nhanh
  const loadWater = useCallback(async (signal?: AbortSignal) => {
    setWaterError("");
    try {
      const result = await browserApi.GET("/water-logs", { params: { query: { limit: 1 } }, signal });
      const log = waterProgressData(result, t.dashboard.waterProgressError);
      if (!signal?.aborted) setWater(log);
    } catch (failure) {
      if (!signal?.aborted) {
        setWaterError(errorText(failure, t.dashboard.waterLoadError, t.offline));
      }
    }
  }, [t.dashboard.waterLoadError, t.dashboard.waterProgressError, t.offline]);

  useEffect(() => {
    const controller = new AbortController();
    void loadWater(controller.signal);
    return () => controller.abort();
  }, [loadWater, profileId]);

  // nnkienn: thử lại với cùng UUID nếu chưa nhận được xác nhận ghi nước
  async function logGlass() {
    if (!water || savingWater) return;
    setSavingWater(true);
    setWaterSaved(false);
    setWaterSaveError("");
    try {
      const entry = pendingWater.current ??= { id: crypto.randomUUID(), day: water.day };
      apiData(await browserApi.PUT("/water-logs/{entry_id}", {
        params: { path: { entry_id: entry.id } }, body: { day: entry.day, amount_ml: water.glass_ml },
      }));
      pendingWater.current = undefined;
      setWaterSaved(true);
      await loadWater();
    } catch (failure) {
      setWaterSaveError(errorText(failure, t.error));
    } finally {
      setSavingWater(false);
    }
  }

  const activity = today && todayAction(t, today.status);
  const preview = today?.preview;
  const day = today?.day ?? nutrition?.day ?? water?.day;
  const text = brief && todayBriefText(t, brief, locale);
  const completed = report?.current.totals.completed_workouts;
  const weekTotal = weekProgressText(t.dashboard.weekTotal, locale, report, goal);
  return <div className="fit-dashboard">
    <div className="dashboard-band">
      <header className="dashboard-heading">
        <div>
          {day && <p className="dashboard-date">{formatPlanDate(day, locale)}</p>}
          <h1 id="fit-dashboard-title" tabIndex={-1}>{text?.greeting ?? t.dashboard.today}</h1>
          {text?.streak && <p className="fit-tag dashboard-streak"><NavIcon name="flame" />{text.streak}</p>}
        </div>
      </header>
      {text && <div className="dashboard-basis">
        <p id="fit-plan-basis">{t.dashboard.planBasis}</p>
        <ul aria-labelledby="fit-plan-basis">{text.basis.map(item => <li key={item}>{item}</li>)}</ul>
      </div>}
      {caution && <Notice>{caution}</Notice>}
      {error && <Notice status="alert">{error}</Notice>}
      <section className="panel dashboard-today flow" aria-labelledby="fit-today-title">
        {preview && <div className="dashboard-session-tags">
          <span className="fit-tag">{t.workout.sessionPosition.replace("{number}", number.format(preview.session_number))
            .replace("{total}", number.format(preview.session_count))}</span>
        </div>}
        <h2 id="fit-today-title">{t.workout.title}</h2>
        {preview?.exercises.length ? <ol className="dashboard-exercises" aria-label={t.workout.title}
          tabIndex={preview.exercises.length > 2 ? 0 : undefined}>
          {preview.exercises.map((exercise, index) => <li key={exercise.exercise_id + ":" + index}>
            <span className="fit-number" aria-hidden="true">{number.format(index + 1)}</span>{exercise.name_vi}
          </li>)}
        </ol> : activity && <div className="dashboard-workout-status">
          {today?.exercise && <strong>{today.exercise.name_vi}</strong>}
          <p>{activity.hint}</p>
          {activity.destination === "week" && text?.next && <p className="dashboard-next"><NavIcon name="calendar" />{text.next}</p>}
          {today?.status === "complete" && today.completed_sets !== undefined &&
            <p>{t.workout.completedSets.replace("{count}", number.format(today.completed_sets))}</p>}
        </div>}
        {activity?.destination === "week"
          ? <a className="button dashboard-link" href="#fit-week">{activity.label}<NavIcon name="down" /></a>
          : activity && <Link className="button dashboard-link" href="/app/workout">
            {today?.status === "ready" ? t.workout.startTraining : activity.label}
          </Link>}
        {workoutError && <>
          <Notice status="alert">{workoutError}</Notice>
          <button className="button" onClick={() => setAttempt(current => current + 1)}>{t.retry}</button>
        </>}
        {!activity && !workoutError && <div className="fit-skeleton dashboard-workout-skeleton" role="status">
          <span className="sr-only">{t.loading}</span>
        </div>}
      </section>
      {/* nnkienn: vườn nhỏ — thẻ cây ngay sau buổi tập (buổi kế tiếp luôn đứng đầu); ghi nước ngay trong thẻ */}
      <HabitTreeCard state={habit} quickWater={water && { amount: water.glass_ml, busy: savingWater, error: waterSaveError, onAdd: logGlass }} />
    </div>

    <section className="dashboard-hero" aria-label={t.dashboard.todayNutrition}>
      <NutritionSummary title={t.dashboard.todayNutrition} meals={nutrition} loading={!nutrition && !targetError} compact>
        {targetError && <div className="flow">
          <Notice status="alert">{targetError}</Notice>
          <button className="secondary" onClick={() => setAttempt(current => current + 1)}>{t.retry}</button>
        </div>}
      </NutritionSummary>
    </section>

    <div className="dashboard-columns">
      <section className="panel dashboard-water" aria-labelledby="fit-water-title">
        <h2 id="fit-water-title">{t.dashboard.water}</h2>
        {water && <>
          <p className="fit-number dashboard-water-total">{number.format(water.total_ml)} <small>{t.dashboard.milliliter}</small></p>
          <p className="dashboard-label">{t.dashboard.waterGoal.replace("{amount}", number.format(water.goal_ml))}</p>
          <p className="sr-only">{water.remaining_ml === 0 ? t.dashboard.waterGoalReached
            : t.dashboard.waterRemaining.replace("{amount}", number.format(water.remaining_ml))}</p>
          <button type="button" className="button dashboard-water-add" disabled={savingWater} aria-disabled={savingWater || undefined} aria-busy={savingWater || undefined}
            onClick={logGlass} aria-label={waterSaveError ? undefined : t.dashboard.waterQuickAdd.replace("{amount}", number.format(water.glass_ml))}>
            {!waterSaveError && !savingWater && <NavIcon name="plus" />}
            {waterSaveError ? t.retry : t.dashboard.waterQuickAmount.replace("{amount}", number.format(water.glass_ml))}
          </button>
        </>}
        {!water && !waterError && <div className="fit-skeleton fit-water-skeleton" role="status"><span className="sr-only">{t.loading}</span></div>}
        {waterError && <>
          <Notice status="alert">{waterError}</Notice>
          <button className="secondary" onClick={() => loadWater()}>{t.retry}</button>
        </>}
        {waterSaveError && <Notice status="alert">{waterSaveError}</Notice>}
        {waterSaved && <p className="sr-only" role="status">{t.dashboard.waterSaved}</p>}
        <Link className="dashboard-water-history" href="/app/journal#water-entry">{t.dashboard.waterHistory}</Link>
      </section>
      {reportError ? <section className="panel dashboard-progress flow">
        <Notice status="alert">{reportError}</Notice>
        <button className="secondary" onClick={retryReport}>{t.retry}</button>
      </section> : <Link href="/app/reports" className="panel dashboard-progress dashboard-progress-link" aria-labelledby="fit-progress-title">
        <h2 id="fit-progress-title">{t.dashboard.weekTitle}</h2>
        {completed !== undefined ? <>
          <p className="fit-number dashboard-progress-total">{weekTotal ?? number.format(completed)}</p>
          <p className="dashboard-label">{t.dashboard.weekCompletedLabel}</p>
          {goal != null && <WorkoutWeekDots completed={completed} goal={goal} />}
        </> : <span className="fit-skeleton fit-water-skeleton" role="status"><span className="sr-only">{t.loading}</span></span>}
      </Link>}
    </div>

    <WeekPlan plan={plan} profileId={profileId} today={day} onChange={onPlanChange} />
    {day && <WeightJournal day={day} onWeightChange={() => setAttempt(current => current + 1)} />}
  </div>;
}
