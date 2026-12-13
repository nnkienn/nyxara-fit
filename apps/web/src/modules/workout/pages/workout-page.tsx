"use client";

import { useFitCopy } from "@/i18n/copy";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { Link, useRouter } from "@/i18n/navigation";
import { Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { apiData, FitApiError, formatPlanDate, formatRestTime, previewWorkoutSwap, savePlanChange, shiftCalendarDay, workoutDose, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { doseLabel, highlightLabel, previousLabel, resultLabel } from "../../../../../../packages/shared/src/copy/workout";
import { browserSets, useBrowserSets } from "../browser-sets";
import { queuedKeys, sendSet } from "../set-queue";
import { useHoldTimer } from "../session-tools";
import { advancePrompt, finishQuestion, recordSetInput, restOptions, workoutSummary,
  type InitialLoad, type RestAction, type WorkoutCommand } from "../../../../../../packages/shared/src/workout-clock";
import { useConfirmation } from "@/components/layout/confirm-dialog";
import { WorkoutStreak } from "@/modules/journal/components/weekly-nutrition";
import { useActivityReport, weekProgressText } from "@/modules/journal/use-activity-report";
import { Loading, NavIcon, Notice, Shell } from "@/components/layout/shell";
import { ChangeOptions } from "../components/change-options";
import { FreeActivity } from "../components/free-activity";
import { formLoad, LoadInputs, WeekPlan } from "../components/week-plan";
import { WorkoutWeekDots } from "../components/workout-week-dots";
import "../workout.css";
import fitMascot from "../../../../../../packages/shared/assets/fit-mascot.png";

type Workout = components["schemas"]["TodayWorkout"];
type Effort = NonNullable<components["schemas"]["FinishWorkoutInput"]["effort"]>;
type Pain = components["schemas"]["WorkoutPainInput"]["pain"];
type WorkoutVersion = Pick<Workout, "plan_id" | "day" | "revision">;
const efforts = [1, 2, 3] as const;
const settingPhotos = {
  gym: "/images/nyxara-fit-gym-workout.webp",
  home: "/images/dashboard-training.webp",
  park: "/images/dashboard-run.webp",
  other: undefined,
} satisfies Record<components["schemas"]["WorkoutPreview"]["setting"], string | undefined>;

// nnkienn: bọc phần đọc tham số lịch để tuyến có thể render tĩnh
export function WorkoutPage() {
  return <Suspense fallback={<Loading />}><WorkoutContent /></Suspense>;
}

// nnkienn: buổi tập theo từng bước, dùng trạng thái và revision do backend cấp
function WorkoutContent() {
  const { t, easy, locale } = useFitCopy();
  const copy = t.workout;
  const router = useRouter();
  const [workout, setWorkout] = useState<Workout>();
  const [profileId, setProfileId] = useState<string>();
  const week = useSearchParams().get("view") === "week";
  const [plan, setPlan] = useState<components["schemas"]["Plan"] | null>();
  const [weekError, setWeekError] = useState("");
  const [simple, setSimple] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [initialLoad, setInitialLoad] = useState<InitialLoad | null>();
  const [early, setEarly] = useState(false);
  const { requestConfirmation, confirmation } = useConfirmation();
  const [painStep, setPainStep] = useState<"screen" | "location">();
  const [pain, setPain] = useState<Pain>();
  const [effort, setEffort] = useState<Effort>();
  const [urgent, setUrgent] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [steps, setSteps] = useState<string[]>();
  const [alternatives, setAlternatives] = useState<components["schemas"]["ExerciseAlternatives"]>();
  const sending = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const status = workout?.status;
  const idle = status === "skipped" || status === "rest_day" || status === "no_exercises" || status === "no_plan";
  const terminal = status === "complete" || status === "ended";
  const progressProfile = !simple && (week || idle) ? profileId : undefined;
  const progress = useActivityReport(progressProfile, week ? "weekly-summary" : "week", workout?.day, workout?.revision);
  const planned = workout?.completion?.week_planned ?? workout?.preview?.session_count
    ?? workout?.next?.preview.session_count ?? plan?.sessions.length;
  const weekText = weekProgressText(t.dashboard.weekProgress, locale, progress.report, planned);

  // nnkienn: khôi phục buổi đã lưu và chế độ hiển thị theo hồ sơ
  const load = useCallback(async () => {
    setError("");
    try {
      const [profile, today] = await Promise.all([
        browserApi.GET("/profiles/me"), browserApi.GET("/workouts/today", { params: { query: { preview: true } } }),
      ]);
      const me = apiData(profile);
      setProfileId(me.id);
      setSimple(me.ui_mode === "simple");
      setWorkout(apiData(today));
      setEarly(false);
      setInitialLoad(undefined);
      setEffort(undefined);
      setAlternatives(undefined);
    } catch (failure) {
      if (failure instanceof FitApiError && failure.status === 401) router.replace("/login");
      setError(errorText(failure, t.error));
    }
  }, [router, t.error]);

  useEffect(() => { void load(); }, [load]);
  const { pending, setPending } = useBrowserSets(load,
    useCallback((failure: unknown) => setError(errorText(failure, copy.retrySave)), [copy.retrySave]), profileId);
  useEffect(() => {
    if (workout) heading.current?.focus();
  }, [workout?.status, workout?.exercise?.exercise_id, painStep, urgent, alternatives, early, initialLoad]);

  // nnkienn: chỉ bỏ lượt xung đột khi người tập đã đồng ý
  async function discardConflict() {
    if (!profileId) return;
    const [key] = queuedKeys(browserSets, profileId);
    if (!key) return;
    if (!await requestConfirmation(copy.syncConflict, copy.discardSet, true, { cancelLabel: t.back })) return;
    browserSets.remove(key);
    setPending(undefined);
    await load();
  }

  // nnkienn: tải lộ trình khi mở Cả tuần, dùng phản hồi mới nhất khi chỉnh lịch
  const loadWeek = useCallback(async (signal?: AbortSignal) => {
    if (!profileId) return;
    setWeekError("");
    try {
      const next = apiData(await browserApi.GET("/plans/{profile_id}", { params: { path: { profile_id: profileId } }, signal }));
      if (!signal?.aborted) setPlan(next);
    } catch (failure) {
      if (!signal?.aborted) setWeekError(errorText(failure, t.setup.loadError));
    }
  }, [profileId, t.setup.loadError]);

  const needsWeek = week || (idle && !workout?.next);
  // nnkienn: mở lịch tuần hoặc lấy số buổi xếp thật nếu ngày nghỉ không còn buổi kế tiếp
  useEffect(() => {
    if (simple || !profileId || !needsWeek) return;
    const controller = new AbortController();
    void loadWeek(controller.signal);
    return () => controller.abort();
  }, [loadWeek, profileId, simple, needsWeek, week]);

  const resting = workout?.status === "rest" && !painStep && !urgent;
  useEffect(() => {
    if (!resting) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [resting]);

  const activeExercise = workout?.exercise?.exercise_id;
  useEffect(() => {
    setSteps(undefined);
    if (!simple || !activeExercise) return;
    let active = true;
    void browserApi.GET("/exercises/{exercise_id}", { params: { path: { exercise_id: activeExercise } } })
      .then(apiData).then((guide) => { if (active) setSteps(guide.steps); })
      .catch((failure: unknown) => { if (active) setError(errorText(failure, t.error)); });
    return () => { active = false; };
  }, [activeExercise, simple]);

  // nnkienn: tải lựa chọn từ đúng bài đang tập hoặc đang nghỉ
  async function openSwap() {
    if (!workout || sending.current) return;
    sending.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setAlternatives(await previewWorkoutSwap(browserApi, workout));
    } catch (failure) {
      if (failure instanceof FitApiError && failure.status === 409) {
        await load();
        setNotice(errorText(failure, copy.changed));
      } else {
        setError(errorText(failure, t.error));
      }
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  // nnkienn: gửi một thao tác, đồng bộ lại khi thiết bị khác đã cập nhật buổi tập
  async function send(command: WorkoutCommand | "pullForward", version: WorkoutVersion | undefined = workout) {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (command === "pullForward") {
        if (!profileId || !workout?.pull_forward_session_id) return;
        setPlan(await savePlanChange(browserApi, {
          path: { profile_id: profileId, session_id: workout.pull_forward_session_id },
          revision: workout.revision ?? 0,
        }, workout.day));
        await load();
        return;
      }
      if (!version?.plan_id || !profileId) return;
      const body = { ...command, plan_id: version.plan_id, day: version.day, revision: version.revision ?? 0 };
      const next = body.action === "record_set"
        ? await sendSet(browserApi, browserSets, profileId, body, crypto.randomUUID())
        : apiData(await browserApi.POST("/workouts/today/actions", {
          params: { query: { preview: !simple } }, body,
        }));
      if (!next) { setPending("waiting"); return; }
      setWorkout(next);
      setEarly(false);
      setInitialLoad(undefined);
      setEffort(undefined);
      setAlternatives(undefined);
      setPainStep(undefined);
      setPain(undefined);
      if (next.swapped) setNotice(copy.swapped);
      if (next.skipped) setNotice(copy.skipped);
    } catch (failure) {
      if (failure instanceof FitApiError && failure.status === 409) {
        setAlternatives(undefined);
        setPainStep(undefined);
        setPain(undefined);
        await load();
        setNotice(copy.changed);
      } else {
        setError(errorText(failure, copy.retrySave));
      }
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  const setCount = simple ? copy.roundCount : copy.setCount;
  const current = workout?.exercise;
  const target = current?.prescription ?? initialLoad;
  const number = new Intl.NumberFormat(locale);
  const preview = workout?.preview;
  const upcoming = workout?.next;
  const nextExercise = workout?.exercise_number && preview?.exercises[workout.exercise_number];
  // nnkienn: dùng cùng nhãn số hiệp, số lần và mức tạ trong hai danh sách
  const exerciseDose = (rx: components["schemas"]["Prescription"] | null | undefined) => {
    if (!rx) return <span className="fit-workout-no-dose">{t.planEdit.noLoad}</span>;
    const { volume, weight } = rx.hold_seconds ? { volume: doseLabel(t, number, rx), weight: undefined } : workoutDose(t, number, rx);
    return <span className="fit-workout-dose"><small>{volume}</small>{weight && <small>{weight}</small>}</span>;
  };
  const weekProgress = <>
    {progress.report && <div className="fit-workout-done-progress">
      <p>{weekText ?? `${t.journal.workouts}: ${number.format(progress.report.current.totals.completed_workouts)}`}</p>
      {!!progress.report.current.totals.partial_workouts &&
        <p>{copy.partial.replace("{count}", number.format(progress.report.current.totals.partial_workouts))}</p>}
      <p>{t.freeActivity.days} · {number.format(progress.report.current.totals.active_days)}</p>
      <p>{t.freeActivity.summary.replace("{count}", number.format(progress.report.current.totals.activity_minutes))}</p>
      {planned != null && <WorkoutWeekDots completed={progress.report.current.totals.completed_workouts} goal={planned} />}
    </div>}
    {progress.summary && <WorkoutStreak weeks={progress.summary.workout_streak_weeks} />}
    {(progress.error || (!week && weekError)) && <>
      <Notice status="alert">{progress.error || weekError}</Notice>
      <button className="text-button" onClick={() => { progress.retry(); if (weekError) void loadWeek(); }}>{t.retry}</button>
    </>}
  </>;
  const back = <Link className="secondary" href="/app">{simple ? easy.back : copy.back}</Link>;
  const stopped = urgent || status === "stopped";
  const title = stopped ? copy.stopped
    : painStep === "screen" ? copy.safetyQuestion : painStep === "location" ? copy.painPrompt
    : alternatives ? t.planEdit.replace
    : early ? copy.early : status === "rest" ? copy.rest : status === "exercise" && current ? current.name_vi
    : status === "effort" ? copy.effortTitle : status === "complete" ? copy.done : status === "ended" ? (simple ? copy.noSets : copy.overviewTitles.ended) : copy.title;
  const progressText = `${copy.exercise} ${number.format(workout?.exercise_number ?? 0)} ${copy.of} ${number.format(workout?.exercise_count ?? 0)}`;
  const lastExercise = !!current && workout?.exercise_number === workout?.exercise_count;
  const nextLabel = lastExercise ? copy.endExercises : copy.next;
  const rest = workout && restOptions(workout, copy, simple, number);
  const summary = workout && workoutSummary(workout, t, locale);
  const settingLoad = !simple && current?.needs_initial_load && initialLoad === undefined;

  // nnkienn: xác nhận trên đúng phiên bản sẽ gửi, kể cả khi mở lại buổi
  async function advance(action: RestAction) {
    if (!workout) return;
    const prompt = advancePrompt(workout, copy, number, simple, action);
    if (prompt && !await requestConfirmation(prompt.title, copy.agree, false,
      { description: prompt.detail, cancelLabel: t.back })) return;
    void send({ action });
  }

  // nnkienn: ở Đơn giản chọn kết thúc sớm để mở bước xác nhận riêng
  const endEarly = simple
    ? <label className="check"><input type="checkbox" disabled={busy} checked={early}
        onChange={() => { setError(""); setEarly(true); }} />{copy.early}</label>
    : <button type="button" className="text-button" disabled={busy}
        onClick={() => { setError(""); setEarly(true); }}>{copy.early}</button>;
  const details = current && <>
    {target && <p className={simple ? undefined : "fit-session-target"}>
      {doseLabel(t, number, target, simple)}
    </p>}
    {!!current.previous_sets?.length && <p>{copy.previous} · {previousLabel(t, number, current.previous_sets)}</p>}
    {current.load_reason && <p>{current.load_reason}</p>}
  </>;
  const timed = !!current?.prescription?.hold_seconds;
  const timer = useHoldTimer(timed && status === "exercise" && !early && !painStep && !alternatives && !stopped);
  const clockText = copy.seconds.replace("{count}", number.format(timer.seconds));
  const timerLabel = timer.running ? copy.stopTimer : copy.startTimer;

  // nnkienn: dừng đồng hồ và xác nhận thời gian thực trước khi ghi
  async function recordRound() {
    const seconds = timed ? timer.toggle() : undefined;
    if (timed && !seconds) return;
    const title = seconds ? easy.workout.confirmTime : easy.workout.confirmRound;
    const detail = seconds ? copy.seconds.replace("{count}", number.format(seconds)) : current?.name_vi;
    if (await requestConfirmation(title, copy.agree, false, { description: detail, cancelLabel: t.back })) {
      void send({ action: "record_set", seconds });
    }
  }
  const setsDone = current?.sets_completed ?? 0;
  const setsPlanned = Math.max(target?.sets ?? 0, setsDone);
  // nnkienn: chấm hiệp của bài hiện tại, chấm vừa ghi nảy lên
  const setDots = <p className="fit-session-sets">
    <span>{setCount}</span>
    <strong>{number.format(setsDone)}{target && <small>/{number.format(target.sets)}</small>}</strong>
    {setsPlanned > 0 && <span className="fit-session-dots" aria-hidden="true">
      {Array.from({ length: setsPlanned }, (_, index) => <i key={index} data-done={index < setsDone || undefined} />)}
    </span>}
  </p>;
  // nnkienn: dùng lại bước sàng lọc đau cho lúc tập và lúc nghỉ
  const reportPain = <button type="button" className="danger-button" disabled={busy}
    onClick={() => { setError(""); setPainStep("screen"); }}>{copy.pain}</button>;
  let actions: ReactNode;

  if (stopped) {
    const emergency = urgent || workout?.stopped === "urgent";
    const retry = urgent && (status === "exercise" || status === "rest") && (error || notice === copy.changed);
    actions = <>
      <Notice status="alert">{emergency ? copy.urgentAdvice
        : workout?.stopped === "screening" ? copy.screeningAdvice : copy.painAdvice}</Notice>
      <div className="workout-actions">
        {emergency && <a className="button" href="tel:115">{copy.call}</a>}
        {retry ? <button className="secondary" disabled={busy}
          onClick={() => send({ action: "report_pain", pain: "urgent" })}>{t.retry}</button> : back}
      </div>
    </>;
  } else if (painStep === "screen") {
    actions = <div className="workout-actions">
      <button className="button" disabled={busy} onClick={() => {
        setUrgent(true);
        void send({ action: "report_pain", pain: "urgent" });
      }}>{copy.urgentYes}</button>
      <button className="secondary" disabled={busy} onClick={() => setPainStep("location")}>{copy.urgentNo}</button>
    </div>;
  } else if (painStep === "location") {
    actions = <form className="flow" onSubmit={(event) => {
      event.preventDefault();
      if (!pain) { setError(copy.choosePain); return; }
      void send({ action: "report_pain", pain });
    }}>
      <label>{copy.painPrompt}<select required value={pain ?? ""} onChange={(event) => {
        const chosen = event.target.value as Pain | "";
        setPain(chosen || undefined);
      }}>
        <option value="">{t.choose}</option>
        <option value="ongoing">{copy.painOngoing}</option>
        {(Object.entries(t.profileForm.joints)).map(([joint, label]) =>
          <option value={joint} key={joint}>{label}</option>)}
      </select></label>
      <p>{copy.painLight}</p>
      <div className="workout-actions">
        <button className="button" disabled={busy}>{copy.confirmPain}</button>
        <button type="button" className="secondary" disabled={busy} onClick={() => {
          setPainStep(undefined); setPain(undefined); setError("");
        }}>{t.back}</button>
      </div>
    </form>;
  } else if (pending) {
    actions = <>
      <Notice status="alert">{pending === "waiting" ? copy.pendingSet : copy.syncConflict}</Notice>
      {pending === "conflict" && <button type="button" className="secondary" onClick={discardConflict}>{copy.discardSet}</button>}
      {current && reportPain}
    </>;
  } else if (alternatives) {
    actions = <>
      {resting && workout?.rest_started_at &&
        <p className="workout-clock">{formatRestTime(workout.rest_started_at, now)}</p>}
      <ChangeOptions label={t.planEdit.chooseExercise} empty={t.planEdit.noExercises} busy={busy}
        options={alternatives.alternatives.map(item => ({ value: item.exercise_id, label: item.name_vi }))}
        onConfirm={exercise_id => send({ action: "swap_exercise", exercise_id }, alternatives)}
        onCancel={() => { setAlternatives(undefined); setError(""); }} />
    </>;
  } else if (!early && status === "exercise" && current) {
    actions = simple ? <>
      <p className="workout-progress">{progressText}</p>
      {details}
      <p>{current.explanation}</p>
      {steps && <ol className="workout-guide">{steps.map((step, index) => <li key={index}>{step}</li>)}</ol>}
      <p>{setCount} <strong className="workout-number">{setsDone}</strong></p>
      {timed && <p className="workout-clock" role="timer">{clockText}</p>}
      {endEarly}
      <div className="workout-actions">
        <button className="button" disabled={busy} onClick={recordRound}>{timed ? timerLabel : copy.recordRound}</button>
        {reportPain}
      </div>
    </> : <>
      {details}
      <p className="fit-session-tip">{current.explanation}</p>
      {timed ? <>
        {setDots}
        <p role="timer" className="workout-clock">{clockText}</p>
        <button className="button fit-session-main" disabled={busy} onClick={recordRound}>{timerLabel}</button>
      </> : settingLoad ? <form key="target" className="flow" onSubmit={event => {
        event.preventDefault();
        const load = formLoad(event.currentTarget);
        if (!load) { setError(copy.invalidLoad); return; }
        setError("");
        setInitialLoad(load);
      }}>
        <h2>{copy.initialTitle}</h2>
        <LoadInputs />
        <button className="button fit-session-main" disabled={busy}>{copy.setLoad}</button>
        <button type="button" className="secondary" disabled={busy}
          onClick={() => { setError(""); setInitialLoad(null); }}>{copy.logOnly}</button>
      </form> : <>
        {setDots}
        <form key="actual" className="flow" onSubmit={event => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const command = recordSetInput(String(form.get("reps")), String(form.get("weight")), initialLoad);
          if (!command) { setError(copy.invalidSet); return; }
          void send(command);
        }}>
          <fieldset className="fit-session-more">
            <legend>{copy.setDetails}</legend>
            <label>{copy.actualReps}<input type="number" name="reps" min="1" max="300" inputMode="numeric" required={!!initialLoad} /></label>
            <label>{t.planEdit.weight}<input name="weight" inputMode="decimal"
              defaultValue={target?.weight_kg ?? ""} /></label>
          </fieldset>
          <button className="button fit-session-main" disabled={busy} aria-busy={busy || undefined}>{copy.recordSet}</button>
        </form>
      </>}
      <div className="fit-session-more">
        <button className="secondary" disabled={busy} onClick={openSwap}>{t.planEdit.replace}</button>
        <button className="secondary" disabled={busy} onClick={() => advance("next")}>{nextLabel}</button>
      </div>
      <div className="fit-session-foot">
        <Link className="text-button" href={`/exercises/${encodeURIComponent(current.exercise_id)}?from=workout`}>{t.exercise}</Link>
        {endEarly}
        {reportPain}
      </div>
    </>;
  } else if (!early && status === "rest" && current && workout?.rest_started_at && rest) {
    const clock = formatRestTime(workout.rest_started_at, now);
    actions = simple ? <form className="flow" onSubmit={event => {
      event.preventDefault();
      const choice = new FormData(event.currentTarget).get("after-rest");
      void advance(choice === "next" ? "next" : rest.action);
    }}>
      <p className="workout-progress">{progressText}</p>
      <p>{current.name_vi}</p>
      <p className="workout-clock">{clock}</p>
      <p>{setCount} <strong className="workout-number">{setsDone}</strong></p>
      {rest.remaining && <p>{rest.remaining}</p>}
      {rest.action === "resume" ? <fieldset className="workout-efforts">
        <legend>{copy.restChoice}</legend>
        <label className="check"><input type="radio" name="after-rest" value="resume" defaultChecked />{rest.label}</label>
        <label className="check"><input type="radio" name="after-rest" value="next" />{nextLabel}</label>
      </fieldset> : <p>{rest.label}</p>}
      {endEarly}
      <div className="workout-actions">
        <button className="button" disabled={busy}>{copy.guided}</button>
        {reportPain}
      </div>
    </form> : <>
      <div className="fit-rest-clock">
        <svg viewBox="0 0 270 270" aria-hidden="true">
          <circle cx="135" cy="135" r="120" />
        </svg>
        <div className="fit-rest-time">
          <span>{copy.rest}</span><time className="fit-number">{clock}</time>
        </div>
      </div>
      <div className="fit-rest-exercise">
        <h1 ref={heading} tabIndex={-1}>{current.name_vi}</h1>
        <p className="fit-tag">{copy.completedSets.replace("{count}", number.format(setsDone))}</p>
        {rest.remaining && <p>{rest.remaining}</p>}
        {nextExercise && <p className="fit-rest-next">{copy.nextUp.replace("{name}", nextExercise.name_vi)}</p>}
        <div className="actions">
          <button className="text-button" disabled={busy} onClick={openSwap}>{t.planEdit.replace}</button>
          {endEarly}
        </div>
      </div>
      <div className="fit-rest-actions">
        <button className="button fit-session-main" disabled={busy} aria-busy={busy || undefined} aria-disabled={busy || undefined}
          onClick={() => advance(rest.action)}>{rest.label}</button>
        <div className={rest.action === "resume" ? "fit-session-more" : "workout-actions"}>
          {rest.action === "resume" && <button className="secondary" disabled={busy} onClick={() => advance("next")}>{nextLabel}</button>}
          {reportPain}
        </div>
      </div>
    </>;
  } else if (workout && (early || status === "effort")) {
    actions = <form className="flow" noValidate onSubmit={event => {
      event.preventDefault();
      if (!early && !effort && workout.completed_sets) {
        setError(copy.chooseEffort);
        event.currentTarget.querySelector<HTMLInputElement>('input[name="workout-effort"]')?.focus();
        return;
      }
      void send({ action: early ? "end_early" : "finish", effort });
    }}>
      {(early || !!workout.untrained_count) && <p>{finishQuestion(workout, copy, number)}</p>}
      {early && !!workout.completed_sets && <p>{copy.keepSets}</p>}
      {workout.completed_sets ? <fieldset className="workout-efforts fit-effort">
        <legend className={early ? undefined : "sr-only"}>{copy.effortChoice}</legend>
        {efforts.map(level => <label className="check" key={level} data-level={level}>
          <input type="radio" name="workout-effort" value={level} required={!early} checked={effort === level}
            onChange={() => { setEffort(level); setError(""); }} />
          {!simple && <span className="fit-effort-meter" aria-hidden="true"><i /><i /><i /></span>}
          {copy.effortLabels[level - 1]}
        </label>)}
      </fieldset> : <p>{copy.noSets}</p>}
      <button className="button fit-session-main" disabled={busy}>{copy.save}</button>
      {early ? <button type="button" className="secondary" disabled={busy}
        onClick={() => { setEarly(false); setEffort(undefined); setError(""); }}>{t.back}</button> : simple && back}
    </form>;
  } else if (terminal && summary) {
    actions = <div className={simple ? "flow" : "fit-workout-done"}>
      {!simple && <>
        {status === "complete" && <Image src={fitMascot} alt="" sizes="128px" />}
        <h1 ref={heading} tabIndex={-1}>{title}</h1>
      </>}
      <p><strong className="fit-number">{summary.sets}</strong> {simple ? copy.totalRounds : copy.totalSets} · {summary.exercises}</p>
      {summary.highlight && <p>{highlightLabel(t, number, workout!.completion!, summary.highlight)}</p>}
      {workout?.completion?.new_records?.map(record => <p className="notice" key={record.exercise_id}>
        <strong>{copy.newBest}</strong> {record.name_vi} · {resultLabel(t, number, record)}
      </p>)}
      {summary.garden && <p className={simple ? undefined : "fit-tag"}>{summary.garden}</p>}
      <p>{summary.week}</p>
      {workout?.completion && <WorkoutWeekDots completed={workout.completion.week_completed} goal={workout.completion.week_planned} />}
      <p>{summary.next}</p>
      <div className="workout-actions">
        <Link className="button" href="/app">{copy.backToday}</Link>
        {!simple && <Link className="secondary" href="/app/reports">{copy.weekReport}</Link>}
      </div>
    </div>;
  } else if (terminal) {
    actions = <><Notice status="alert">{t.error}</Notice><button className="secondary" onClick={load}>{t.retry}</button></>;
  } else if (status === "ready") {
    actions = <div className="workout-actions">
      <button className="button" disabled={busy} aria-disabled={busy || undefined} aria-busy={busy || undefined} onClick={() => send({ action: "start" })}>{simple ? easy.start : copy.startTraining}</button>{back}
    </div>;
  } else if (status) {
    actions = <><p>{status === "skipped" ? copy.overviewTitles.skipped : status === "rest_day" ? copy.restDay : status === "no_exercises" ? copy.noExercises : copy.noPlan}</p>{back}</>;
  } else {
    actions = error ? <button className="secondary" onClick={load}>{t.retry}</button> : <Loading />;
  }

  if (simple || !workout || stopped) {
    return <Shell simple={simple} appChrome navigation={workout && (!stopped || simple) ? "workout" : undefined}>
      <section className="panel narrow flow workout-panel" aria-busy={busy}>
        <h1 ref={heading} tabIndex={-1}>{title}</h1>
        {error && <Notice status="alert">{error}</Notice>}
        <div className={notice && !stopped ? "notice" : "sr-only"} role="status">{!stopped && notice}</div>
        {actions}
        {confirmation}
      </section>
    </Shell>;
  }

  const heroPhoto = !week && preview && settingPhotos[preview.setting];
  const overview = !pending && !painStep && !alternatives
    && (status === "ready" || idle || terminal);
  const moving = !early && !painStep && !alternatives && (status === "exercise" || status === "rest");
  const restView = moving && status === "rest" && !!current && !!workout.rest_started_at;
  const credits = [...new Map((preview?.exercises ?? []).flatMap(item =>
    item.image_credit ? [[item.image_credit.source + item.image_credit.license_url, item.image_credit] as const] : [])).values()];

  // nnkienn: tab Tập luyện chế độ Tiêu chuẩn: xem trước buổi rồi vào thẻ bài hiện tại, mỗi bước một chuyển động
  return <Shell appChrome navigation="workout" screen={restView ? "rest" : "workout"}>
    <section className="fit-workout" data-view={overview ? "overview" : "session"} aria-busy={busy}>
      {overview ? <>
        {(week || !terminal) && <header className="fit-workout-hero" data-photo={heroPhoto ? true : undefined}>
          {heroPhoto && <Image className="fit-workout-photo" src={heroPhoto} alt="" fill sizes="(max-width: 700px) 700px, 520px" preload />}
          <Link className="fit-workout-history" href="/app/reports" aria-label={t.journal.reports}><NavIcon name="history" /></Link>
          <div className="fit-workout-hero-copy">
            {!week && <p>{formatPlanDate(workout.day, locale)}</p>}
            <h1 ref={heading} tabIndex={-1}>{week ? copy.wholeWeek : idle ? copy.overviewTitles[status] : title}</h1>
            {week && plan && <p>{formatPlanDate(plan.week_start, locale)} – {formatPlanDate(shiftCalendarDay(plan.week_start, 6), locale)}</p>}
            {!week && preview && <ul><li>{t.workout.sessionPosition.replace("{number}", number.format(preview.session_number))
              .replace("{total}", number.format(preview.session_count))}</li>
              <li><NavIcon name="workout" />{t.dashboard.exerciseCount.replace("{count}", number.format(preview.exercises.length))}</li>
              <li>{t.profileForm.settings[preview.setting]}</li></ul>}
          </div>
          {!heroPhoto && <Image className="fit-workout-mascot" src={fitMascot} alt="" sizes="96px" />}
        </header>}
        <div className="fit-workout-switch" role="group" aria-label={t.dashboard.training}>
          {/* nnkienn: đồng bộ hai phân đoạn Tập luyện với URL */}
          <button type="button" className="segment-button" aria-pressed={!week}
            onClick={() => router.replace("/app/workout", { scroll: false })}>{t.dashboard.today}</button>
          <button type="button" className="segment-button" aria-pressed={week}
            onClick={() => router.replace("/app/workout?view=week", { scroll: false })}>{copy.wholeWeek}</button>
        </div>
        {error && <Notice status="alert">{error}</Notice>}
        {notice && <Notice>{notice}</Notice>}
        {!week && !terminal && workout.pull_forward_session_id && <button type="button" className="button"
          disabled={busy} onClick={() => send("pullForward")}>{copy.pullForward}</button>}
        {!week && !terminal && <FreeActivity key={workout.day} onChange={progress.retry} />}
        {week ? <>
          <section className="panel fit-week-progress" aria-label={copy.weekProgressTitle}>
            {!progress.report && !progress.error ? <Loading /> : weekProgress}
          </section>
          {weekError ? <div className="flow"><Notice status="alert">{weekError}</Notice><button className="secondary" onClick={() => void loadWeek()}>{t.retry}</button></div>
          : plan && profileId ? <WeekPlan key={plan.id} fromWorkout plan={plan} profileId={profileId} today={workout.day}
            initialDay={idle && status !== "skipped" ? upcoming?.day ?? workout.day : workout.day}
            onChange={next => { setPlan(next); void load(); }} />
          : <Notice>{plan === null ? t.plan.empty : t.loading}</Notice>}
          <Link className="secondary fit-week-report" href="/app/reports?period=week">{copy.weekReport}</Link>
        </> : status === "ready" && preview ? <>
          <ol className="fit-workout-exercises" aria-label={copy.title}>
            {preview.exercises.map((item, index) => <li key={`${item.exercise_id}-${index}`}>
              <Link href={`/exercises/${encodeURIComponent(item.exercise_id)}?from=workout`} className="fit-workout-exercise">
                <span className="fit-workout-thumbnail">
                  {item.image_url ? <Image src={`/api${item.image_url}`} alt="" width={72} height={72} unoptimized /> : <NavIcon name="workout" />}
                  <b aria-hidden="true">{number.format(index + 1)}</b>
                </span>
                <span><strong>{item.name_vi}</strong>{exerciseDose(item.prescription)}</span>
                <NavIcon name="forward" />
              </Link>
            </li>)}
          </ol>
          {credits.length > 0 && <p className="fit-workout-credit">{t.guide.illustration}:{credits.map(credit => <span key={credit.source + credit.license_url}>
            {" "}<a href={credit.source} target="_blank" rel="noreferrer">{credit.author}</a>{" "}
            <a href={credit.license_url} target="_blank" rel="noreferrer">{t.guide.license}</a></span>)}</p>}
          <div className="fit-workout-dock"><button className="button" disabled={busy} aria-disabled={busy || undefined} aria-busy={busy || undefined} onClick={() => send({ action: "start" })}>
            <span><NavIcon name="play" />{copy.startTraining}</span>
            <span className="fit-workout-start-count">{t.dashboard.exerciseCount.replace("{count}", number.format(preview.exercises.length))}</span>
          </button></div>
        </> : idle ? <>
          <section className="panel flow fit-workout-next" aria-labelledby="workout-next-title">
            <h2 id="workout-next-title">{copy.nextWorkout}</h2>
            {upcoming ? <>
              <div className="fit-workout-next-meta">
                <time dateTime={upcoming.day}>{formatPlanDate(upcoming.day, locale)}</time>
                <span className="fit-tag">{t.dashboard.exerciseCount.replace("{count}", number.format(upcoming.preview.exercises.length))}</span>
              </div>
              <ol className="fit-workout-next-list">
                {upcoming.preview.exercises.slice(0, 3).map((item, index) => <li key={`${item.exercise_id}-${index}`}>
                  <strong>{item.name_vi}</strong>{exerciseDose(item.prescription)}
                </li>)}
              </ol>
              {upcoming.preview.exercises.length > 3 && <p className="muted">
                {t.dashboard.moreExercises.replace("{count}", number.format(upcoming.preview.exercises.length - 3))}
              </p>}
            </> : <p className="muted">{status === "no_plan" ? copy.noPlan : copy.noUpcoming}</p>}
            {status === "no_plan" ? <Link className="button" href="/app">{t.plan.create}</Link>
              : <Link className="button" href="/app/workout?view=week" scroll={false}>{copy.viewWeek}</Link>}
          </section>
          <section className="panel flow fit-workout-week-progress" aria-labelledby="workout-week-title">
            <h2 id="workout-week-title">{copy.weekProgressTitle}</h2>
            {weekProgress}
            <Link className="secondary" href="/app/reports">{copy.weekReport}</Link>
          </section>
        </> : <>
          <div className="panel flow fit-workout-state" data-status={status}>{actions}</div>
          {status === "complete" && <p>{copy.moreActivity}</p>}
          <FreeActivity key={workout.day} onChange={progress.retry} />
        </>}
      </> : <div className="panel fit-session" data-status={early ? "effort" : painStep ? "pain" : alternatives ? "swap" : status}
        key={`${workout.revision}-${status}-${current?.exercise_id ?? ""}-${painStep ?? ""}-${alternatives ? 1 : 0}`}>
        {moving && <div className="fit-session-track">
          <div className="fit-session-track-heading">
            <span>{progressText}</span>
            {restView && <Link className="secondary icon-button fit-rest-close" href="/app" aria-label={copy.back}>
              <NavIcon name="close" />
            </Link>}
          </div>
          <ol aria-hidden="true">{Array.from({ length: workout.exercise_count ?? 0 }, (_, index) =>
            <li key={index} data-state={index + 1 < (workout.exercise_number ?? 0) ? "done" : index + 1 === workout.exercise_number ? "current" : undefined} />)}</ol>
        </div>}
        {!restView && <h1 ref={heading} tabIndex={-1}>{title}</h1>}
        {error && <Notice status="alert">{error}</Notice>}
        <div className={notice ? "notice" : "sr-only"} role="status">{notice}</div>
        {actions}
      </div>}
      {confirmation}
    </section>
  </Shell>;
}
