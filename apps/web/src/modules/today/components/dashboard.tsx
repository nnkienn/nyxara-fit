"use client";

import { useFitCopy } from "@/i18n/copy";
import { Link } from "@/i18n/navigation";
import { useCallback,useEffect,useRef,useState } from "react";
import { apiData,formatPlanDate,restDayArt,todayAction,todayBriefText,waterProgressData,type TodayMeals,type components } from "@nyxara-fit/shared";
import { browserApi,errorText } from "@/client/api";
import { FreeActivity } from "@/modules/workout/components/free-activity";
import { WorkoutWeekDots } from "@/modules/workout/components/workout-week-dots";
import { NavIcon,Notice } from "@/components/layout/shell";
import { useActivityReport,weekProgressText } from "@/modules/journal/use-activity-report";
import { useTodayWorkout } from "@/modules/workout/use-today-workout";
import { NutritionSummary } from "@/modules/journal/components/nutrition-summary";
import { HabitTreeCard, useHabitTree } from "./habit-tree";
import { notifyNotificationsChanged } from "@/modules/notifications/services/browser-push";
import "@/modules/journal/nutrition.css";

const previewCount = 3;

// nnkienn: dùng chung thao tác ghi một ly nước cho cả hai chế độ
export function useQuickWater(profileId: string) {
  const { t } = useFitCopy();
  const [water, setWater] = useState<components["schemas"]["WaterDay"]>();
  const [waterError, setWaterError] = useState("");
  const [savingWater, setSavingWater] = useState(false);
  const [waterSaveError, setWaterSaveError] = useState("");
  const [waterSaved, setWaterSaved] = useState(false);
  const pendingWater = useRef<{ id: string; day: string }>(undefined);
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
      notifyNotificationsChanged();
      await loadWater();
    } catch (failure) {
      setWaterSaveError(errorText(failure, t.error));
    } finally {
      setSavingWater(false);
    }
  }

  return { water, savingWater, waterSaveError, waterError, waterSaved, logGlass, loadWater };
}

// nnkienn: tổng quan trực quan và ghi nhanh nước uống theo ngày của máy chủ
export function Dashboard({ profileId, goal, caution, error }: {
  profileId: string; goal?: number; caution?: string; error?: string;
}) {
  const { t, locale } = useFitCopy();
  const [nutrition, setNutrition] = useState<TodayMeals>();
  const [brief, setBrief] = useState<components["schemas"]["TodayBrief"]>();
  const { water, savingWater, waterSaveError, waterError, waterSaved, logGlass, loadWater } = useQuickWater(profileId);
  const [targetError, setTargetError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const number = new Intl.NumberFormat(locale);

  const { today, error: workoutError } = useTodayWorkout(attempt);
  const { report, error: reportError, retry: retryReport } = useActivityReport(profileId, "week");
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
  }, [attempt, profileId, t.setup.targetError, t.offline]);

  // nnkienn: tóm tắt cá nhân chỉ làm giàu phần đầu, lỗi tải thì giữ tiêu đề Hôm nay và các thẻ số liệu riêng
  useEffect(() => {
    const controller = new AbortController();
    void browserApi.GET("/profiles/me/today", { signal: controller.signal }).then(apiData)
      .then(result => { if (!controller.signal.aborted) setBrief(result); }, () => undefined);
    return () => controller.abort();
  }, [attempt, profileId]);

  const activity = today && todayAction(t, today.status);
  const restDay = today?.status === "rest_day";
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
      {/* nnkienn: thông báo dùng toàn chiều ngang trước các thẻ */}
      {(caution || error) && <div className="flow dashboard-notices">
        {caution && <Notice>{caution}</Notice>}
        {error && <Notice status="alert">{error}</Notice>}
      </div>}
      {/* nnkienn: gom Vườn nhỏ và phản hồi ghi nước vào một cột khi màn đủ rộng */}
      <div className="dashboard-garden">
        <HabitTreeCard state={habit} active={activity?.active} caution={!!caution || today?.status === "stopped"} quickWater={water && { amount: water.glass_ml, busy: savingWater, error: waterSaveError, onAdd: logGlass }} />
        {waterError && <div className="flow">
          <Notice status="alert">{waterError}</Notice>
          <button className="secondary" onClick={() => loadWater()}>{t.retry}</button>
        </div>}
        {waterSaved && <p className="sr-only" role="status">{t.dashboard.waterSaved}</p>}
      </div>
      <section className="panel dashboard-today flow" data-rest={restDay || undefined} aria-labelledby="fit-today-title">
        {preview && <div className="dashboard-session-tags">
          <span className="fit-tag">{t.workout.sessionPosition.replace("{number}", number.format(preview.session_number))
            .replace("{total}", number.format(preview.session_count))}</span>
        </div>}
        <header className="dashboard-session">
          <div>
            <h2 id="fit-today-title">{t.workout.title}</h2>
            {restDay && <p>{activity?.hint}</p>}
          </div>
          {restDay && <svg className="fit-rest-art" viewBox={restDayArt.viewBox} aria-hidden="true">
            <g>{restDayArt.layers.backdrop.map(([fill, d]) => <path key={d} fill={fill} d={d} />)}</g>
            <g className="fit-rest-moon">{restDayArt.layers.moon.map(([fill, d]) => <path key={d} fill={fill} d={d} />)}</g>
            <g className="fit-rest-stars-a">{restDayArt.layers.starsGold.map(([fill, d]) => <path key={d} fill={fill} d={d} />)}</g>
            <g className="fit-rest-stars-b">{restDayArt.layers.starsWhite.map(([fill, d]) => <path key={d} fill={fill} d={d} />)}</g>
            <g className="fit-rest-sleeper">{restDayArt.layers.sleeper.map(([fill, d]) => <path key={d} fill={fill} d={d} />)}</g>
            <g className="fit-rest-cloud">{restDayArt.layers.cloud.map(([fill, d]) => <path key={d} fill={fill} d={d} />)}</g>
            <g className="fit-rest-sleeper">{restDayArt.layers.hands.map(([fill, d]) => <path key={d} fill={fill} d={d} />)}</g>
            <g className="fit-rest-z1">{restDayArt.layers.zzzLower.map(([fill, d]) => <path key={d} fill={fill} d={d} />)}</g>
            <g className="fit-rest-z2">{restDayArt.layers.zzzUpper.map(([fill, d]) => <path key={d} fill={fill} d={d} />)}</g>
          </svg>}
        </header>
        {/* nnkienn: Hôm nay gọn — xem trước 3 bài, không có ô cuộn lồng giữ mất thao tác cuộn trang; đủ danh sách ở Tập luyện */}
        {preview?.exercises.length ? <ol className="dashboard-exercises" aria-label={t.workout.title}>
          {preview.exercises.slice(0, previewCount).map((exercise, index) => <li key={exercise.exercise_id + ":" + index}>
            <span className="fit-number" aria-hidden="true">{number.format(index + 1)}</span>{exercise.name_vi}
          </li>)}
          {preview.exercises.length > previewCount && <li className="dashboard-exercises-more">
            {t.dashboard.moreExercises.replace("{count}", number.format(preview.exercises.length - previewCount))}</li>}
        </ol> : !restDay && activity && <div className="dashboard-workout-status">
          {today?.exercise && <strong>{today.exercise.name_vi}</strong>}
          <p>{activity.hint}</p>
          {today?.status === "complete" && today.completed_sets !== undefined &&
            <p>{t.workout.completedSets.replace("{count}", number.format(today.completed_sets))}</p>}
        </div>}
        {/* nnkienn: mở đúng phân đoạn Tập luyện theo trạng thái do backend trả về */}
        {activity && (activity.destination === "week" ?
          <Link className="dashboard-week" href="/app/workout?view=week">
            <NavIcon name="calendar" />
            <div>
              {text?.next && <span className="dashboard-next">{t.workout.nextWorkout}
                <time dateTime={brief?.next_day ?? undefined}>{text.next}</time>
              </span>}
              <span className="dashboard-week-action">{activity.label}<NavIcon name="forward" /></span>
            </div>
          </Link>
          : <Link className="button dashboard-link" href="/app/workout">{activity.label}</Link>)}
        {workoutError && <>
          <Notice status="alert">{workoutError}</Notice>
          <button className="button" onClick={() => setAttempt(current => current + 1)}>{t.retry}</button>
        </>}
        {!activity && !workoutError && <div className="fit-skeleton dashboard-workout-skeleton" role="status">
          <span className="sr-only">{t.loading}</span>
        </div>}
        <FreeActivity key={day} onChange={() => { habit.retry(); retryReport(); }} />
      </section>
      {/* nnkienn: xếp các thẻ số liệu dưới buổi tập trên desktop và cạnh nhau ở tablet */}
      <div className="dashboard-metrics">
        <NutritionSummary title={t.dashboard.todayNutrition} meals={nutrition} loading={!nutrition && !targetError} compact>
          {targetError && <div className="flow">
            <Notice status="alert">{targetError}</Notice>
            <button className="secondary" onClick={() => setAttempt(current => current + 1)}>{t.retry}</button>
          </div>}
        </NutritionSummary>
        {reportError ? <section className="panel dashboard-progress flow">
          <Notice status="alert">{reportError}</Notice>
          <button className="secondary" onClick={retryReport}>{t.retry}</button>
        </section> : <Link href="/app/reports" className="panel dashboard-progress dashboard-progress-link" aria-label={t.journal.viewReport}>
          <h2>{t.dashboard.weekTitle}<NavIcon name="forward" /></h2>
          {report && completed !== undefined ? <>
            <p className="fit-number dashboard-progress-total">{weekTotal ?? number.format(completed)} <small>{t.dashboard.weekCompletedLabel}</small></p>
            {goal != null && <WorkoutWeekDots completed={completed} goal={goal} />}
            <span className="muted">{t.journal.loggedMeals.replace("{count}", number.format(report.current.totals.nutrition?.confirmed_meals ?? 0))}</span>
          </> : <span className="fit-skeleton fit-water-skeleton" role="status"><span className="sr-only">{t.loading}</span></span>}
        </Link>}
      </div>
      {report?.weekly_recap_day && <Link className="secondary"
        href={"/app/reports?period=week&day=" + report.weekly_recap_day}>
        {t.settings.reminders.weeklyRecap}<NavIcon name="forward" />
      </Link>}
    </div>
  </div>;
}
