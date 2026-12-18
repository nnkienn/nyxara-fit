"use client";

import { useFitCopy } from "@/i18n/copy";
import { Link } from "@/i18n/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiData, exerciseName, formatPlanDate, restDayArt, todayAction, todayBriefText, waterProgressData, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { FreeActivity } from "@/modules/workout/components/free-activity";
import { WorkoutWeekDots } from "@/modules/workout/components/workout-week-dots";
import { NavIcon, Notice } from "@/components/layout/shell";
import { weekProgressText } from "@/modules/journal/use-activity-report";
import { NutritionSummary } from "@/modules/journal/components/nutrition-summary";
import { HabitTreeCard } from "./habit-tree";
import { notifyNotificationsChanged } from "@/modules/notifications/services/browser-push";
import "@/modules/journal/nutrition.css";

const previewCount = 3;
type HomeSnapshot = components["schemas"]["HomeSnapshot"];
type WaterDay = components["schemas"]["WaterDay"];
type HabitTree = components["schemas"]["HabitTree"];

// nnkienn: dùng chung thao tác ghi một ly nước cho cả hai chế độ, cập nhật trực tiếp từ day_summary trả về
export function useQuickWater(
  profileId: string,
  managed?: { water?: WaterDay; onWater: (next: WaterDay) => void },
) {
  const { t } = useFitCopy();
  const [localWater, setLocalWater] = useState<WaterDay>();
  const [waterError, setWaterError] = useState("");
  const [savingWater, setSavingWater] = useState(false);
  const [waterSaveError, setWaterSaveError] = useState("");
  const [waterSaved, setWaterSaved] = useState(false);
  const pendingWater = useRef<{ id: string; day: string }>(undefined);
  const isManaged = Boolean(managed);
  const water = managed ? managed.water : localWater;
  const onWaterRef = useRef(managed?.onWater);
  onWaterRef.current = managed?.onWater;

  // nnkienn: lấy tổng nước chính thức khi dùng độc lập hoặc cần thử lại
  const loadWater = useCallback(async (signal?: AbortSignal) => {
    setWaterError("");
    try {
      const result = await browserApi.GET("/water-logs", { params: { query: { limit: 1 } }, signal });
      const log = waterProgressData(result, t.dashboard.waterProgressError);
      if (!signal?.aborted) {
        if (onWaterRef.current) onWaterRef.current(log);
        else setLocalWater(log);
      }
    } catch (failure) {
      if (!signal?.aborted) {
        setWaterError(errorText(failure, t.dashboard.waterLoadError, t.offline));
      }
    }
  }, [t.dashboard.waterLoadError, t.dashboard.waterProgressError, t.offline]);

  useEffect(() => {
    if (isManaged) return;
    const controller = new AbortController();
    void loadWater(controller.signal);
    return () => controller.abort();
  }, [isManaged, loadWater, profileId]);

  // nnkienn: thử lại với cùng UUID nếu chưa nhận được xác nhận ghi nước; dùng thẳng day_summary không gọi lại GET /water-logs
  async function logGlass() {
    if (!water || savingWater) return;
    setSavingWater(true);
    setWaterSaved(false);
    setWaterSaveError("");
    try {
      const entry = pendingWater.current ??= { id: crypto.randomUUID(), day: water.day };
      const saved = apiData(await browserApi.PUT("/water-logs/{entry_id}", {
        params: { path: { entry_id: entry.id } }, body: { day: entry.day, amount_ml: water.glass_ml },
      }));
      pendingWater.current = undefined;
      setWaterSaved(true);
      notifyNotificationsChanged();
      if (saved.day_summary) {
        if (onWaterRef.current) onWaterRef.current(saved.day_summary);
        else setLocalWater(saved.day_summary);
      } else {
        await loadWater();
      }
    } catch (failure) {
      setWaterSaveError(errorText(failure, t.error));
    } finally {
      setSavingWater(false);
    }
  }

  return { water, savingWater, waterSaveError, waterError, waterSaved, logGlass, loadWater };
}

// nnkienn: tổng quan trực quan tải trọn bộ từ GET /profiles/me/home và ghi nhanh nước uống
export function Dashboard({ profileId, caution, error }: {
  profileId: string; caution?: string; error?: string;
}) {
  const { t, locale } = useFitCopy();
  const [home, setHome] = useState<HomeSnapshot>();
  const [homeError, setHomeError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const number = new Intl.NumberFormat(locale);
  const retryHome = useCallback(() => setAttempt(current => current + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setHomeError("");
    void browserApi.GET("/profiles/me/home", { params: { query: { preview: true } }, signal })
      .then(apiData).then(snapshot => {
        if (!signal.aborted) setHome(snapshot);
      }).catch((failure: unknown) => {
        if (!signal.aborted) setHomeError(errorText(failure, t.error, t.offline));
      });
    return () => controller.abort();
  }, [attempt, profileId, t.error, t.offline]);

  const refreshHabitTree = useCallback(() => {
    void browserApi.GET("/habit-tree").then(apiData).then(next => {
      setHome(current => current ? { ...current, habit_tree: next } : current);
    }, () => undefined);
  }, []);

  const handleWaterUpdated = useCallback((nextWater: WaterDay) => {
    setHome(current => current ? { ...current, water: nextWater } : current);
    refreshHabitTree();
  }, [refreshHabitTree]);

  const { water, savingWater, waterSaveError, waterError, waterSaved, logGlass, loadWater } = useQuickWater(
    profileId,
    { water: home?.water, onWater: handleWaterUpdated },
  );

  const setTree = useCallback((next: HabitTree) => {
    setHome(current => current ? { ...current, habit_tree: next } : current);
  }, []);

  const habit = { tree: home?.habit_tree, setTree, error: homeError, retry: retryHome };
  const today = home?.workout;
  const nutrition = home?.meals;
  const brief = home?.brief;
  const report = home?.week_report;
  const activity = today && todayAction(t, today);
  const restDay = today?.status === "rest_day";
  const preview = today?.preview;
  const day = home?.day ?? today?.day ?? nutrition?.day ?? water?.day;
  const text = brief && todayBriefText(t, brief, locale);
  const completed = report?.current.totals.completed_workouts;
  const planned = report?.planned_workouts ?? undefined;
  const weekTotal = weekProgressText(t.dashboard.weekTotal, locale, report, planned);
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
            <span className="fit-number" aria-hidden="true">{number.format(index + 1)}</span>{exerciseName(locale, exercise)}
          </li>)}
          {preview.exercises.length > previewCount && <li className="dashboard-exercises-more">
            {t.dashboard.moreExercises.replace("{count}", number.format(preview.exercises.length - previewCount))}</li>}
        </ol> : !restDay && activity && <div className="dashboard-workout-status">
          {today?.exercise && <strong>{exerciseName(locale, today.exercise)}</strong>}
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
        {homeError && !today && <>
          <Notice status="alert">{homeError}</Notice>
          <button className="button" onClick={retryHome}>{t.retry}</button>
        </>}
        {!activity && !homeError && <div className="fit-skeleton dashboard-workout-skeleton" role="status">
          <span className="sr-only">{t.loading}</span>
        </div>}
        <FreeActivity key={day} onChange={retryHome} />
      </section>
      {/* nnkienn: xếp các thẻ số liệu dưới buổi tập trên desktop và cạnh nhau ở tablet */}
      <div className="dashboard-metrics">
        <NutritionSummary title={t.dashboard.todayNutrition} meals={nutrition} loading={!nutrition && !homeError} compact>
          {homeError && !nutrition && <div className="flow">
            <Notice status="alert">{homeError}</Notice>
            <button className="secondary" onClick={retryHome}>{t.retry}</button>
          </div>}
        </NutritionSummary>
        {homeError && !report ? <section className="panel dashboard-progress flow">
          <Notice status="alert">{homeError}</Notice>
          <button className="secondary" onClick={retryHome}>{t.retry}</button>
        </section> : <Link href="/app/reports" className="panel dashboard-progress dashboard-progress-link" aria-label={t.journal.viewReport}>
          <h2>{t.dashboard.weekTitle}<NavIcon name="forward" /></h2>
          {report && completed !== undefined ? <>
            <p className="fit-number dashboard-progress-total">{weekTotal ?? number.format(completed)} <small>{t.dashboard.weekCompletedLabel}</small></p>
            {planned != null && planned > 0 && <WorkoutWeekDots completed={completed} goal={planned} />}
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
