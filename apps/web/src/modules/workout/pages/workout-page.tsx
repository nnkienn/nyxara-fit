"use client";

import { useFitCopy } from "@/i18n/copy";
import { Link, useRouter } from "@/i18n/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiData, FitApiError, formatRestTime, previewWorkoutSwap, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Notice, Shell } from "@/components/layout/shell";
import { ChangeOptions } from "../components/change-options";

type Workout = components["schemas"]["TodayWorkout"];
type Action = components["schemas"]["WorkoutStepInput"]["action"];
type Effort = NonNullable<components["schemas"]["FinishWorkoutInput"]["effort"]>;
type Pain = components["schemas"]["WorkoutPainInput"]["pain"];
type Command = { action: Action } | { action: "finish"; effort?: Effort } | { action: "report_pain"; pain: Pain }
  | Pick<components["schemas"]["WorkoutSwapInput"], "action" | "exercise_id">;
type WorkoutVersion = Pick<Workout, "plan_id" | "day" | "revision">;
const efforts = [1, 2, 3] as const;

// nnkienn: buổi tập theo từng bước, dùng trạng thái và revision do backend cấp
export function WorkoutPage() {
  const { t } = useFitCopy();
  const copy = t.workout;
  const router = useRouter();
  const [workout, setWorkout] = useState<Workout>();
  const [simple, setSimple] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [painStep, setPainStep] = useState<"screen" | "location">();
  const [pain, setPain] = useState<Pain>();
  const [effort, setEffort] = useState<Effort>();
  const [urgent, setUrgent] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [steps, setSteps] = useState<string[]>();
  const [alternatives, setAlternatives] = useState<components["schemas"]["ExerciseAlternatives"]>();
  const sending = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  // nnkienn: khôi phục buổi đã lưu và chế độ hiển thị theo hồ sơ
  const load = useCallback(async () => {
    setError("");
    try {
      const [profile, today] = await Promise.all([
        browserApi.GET("/profiles/me"), browserApi.GET("/workouts/today"),
      ]);
      setSimple(apiData(profile).ui_mode === "simple");
      setWorkout(apiData(today));
      setAlternatives(undefined);
    } catch (failure) {
      if (failure instanceof FitApiError && failure.status === 401) router.replace("/login");
      setError(errorText(failure, t.error));
    }
  }, [router, t.error]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (workout) heading.current?.focus();
  }, [workout?.status, workout?.exercise?.exercise_id, painStep, urgent, alternatives]);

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
  async function send(command: Command, version: WorkoutVersion | undefined = workout) {
    if (!version?.plan_id || sending.current) return;
    sending.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const next = apiData(await browserApi.POST("/workouts/today/actions", {
        body: { ...command, plan_id: version.plan_id, day: version.day, revision: version.revision ?? 0 },
      }));
      setWorkout(next);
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
  const totalSets = simple ? copy.totalRounds : copy.totalSets;
  const current = workout?.exercise;
  const status = workout?.status;
  const back = <Link className="secondary" href="/app">{copy.back}</Link>;
  const title = urgent || status === "stopped" ? copy.stopped
    : painStep === "screen" ? copy.safetyQuestion : painStep === "location" ? copy.painPrompt
    : alternatives ? t.planEdit.replace
    : status === "rest" ? copy.rest : status === "exercise" && current ? current.name_vi
    : status === "effort" ? copy.effortTitle : status === "complete" ? copy.done : copy.title;
  const progress = <p className="workout-progress">
    {copy.exercise} {workout?.exercise_number} {copy.of} {workout?.exercise_count}
  </p>;
  const nextLabel = workout?.exercise_number === workout?.exercise_count ? copy.endExercises : copy.next;
  const swapButton = !simple && <button className="secondary" disabled={busy} onClick={openSwap}>
    {t.planEdit.replace}
  </button>;
  let actions;

  if (urgent || status === "stopped") {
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
  } else if (alternatives) {
    actions = <>
      {resting && workout?.rest_started_at &&
        <p className="workout-clock">{formatRestTime(workout.rest_started_at, now)}</p>}
      <ChangeOptions label={t.planEdit.chooseExercise} empty={t.planEdit.noExercises} busy={busy}
        options={alternatives.alternatives.map(item => ({ value: item.exercise_id, label: item.name_vi }))}
        onConfirm={exercise_id => send({ action: "swap_exercise", exercise_id }, alternatives)}
        onCancel={() => { setAlternatives(undefined); setError(""); }} />
    </>;
  } else if (status === "exercise" && current) {
    actions = <>
      {progress}
      <p>{current.explanation}</p>
      {simple && steps && <ol className="workout-guide">{steps.map((step, index) => <li key={index}>{step}</li>)}</ol>}
      <p>{setCount} <strong className="workout-number">{current.sets_completed ?? 0}</strong></p>
      <div className="workout-actions">
        <button className="button" disabled={busy} onClick={() => send({ action: "record_set" })}>
          {simple ? copy.recordRound : copy.recordSet}
        </button>
        <button className="secondary" disabled={busy} onClick={() => setPainStep("screen")}>{copy.pain}</button>
        {swapButton}
        {!simple && <button className="secondary" disabled={busy} onClick={() => send({ action: "next" })}>{nextLabel}</button>}
      </div>
      {!simple && <Link className="back" href={`/exercises/${encodeURIComponent(current.exercise_id)}`}>{t.exercise}</Link>}
    </>;
  } else if (status === "rest" && current && workout?.rest_started_at) {
    actions = <>
      {progress}
      <p>{current.name_vi}</p>
      <p className="workout-clock">{formatRestTime(workout.rest_started_at, now)}</p>
      <p>{setCount} <strong className="workout-number">{current.sets_completed ?? 0}</strong></p>
      <div className="workout-actions">
        <button className="button" disabled={busy} onClick={() => send({ action: "resume" })}>{copy.resume}</button>
        <button className="secondary" disabled={busy} onClick={() => send({ action: "next" })}>{nextLabel}</button>
        {swapButton}
      </div>
    </>;
  } else if (status === "effort") {
    actions = workout?.completed_sets ? <form className="flow" onSubmit={(event) => {
      event.preventDefault();
      if (!effort) { setError(copy.chooseEffort); return; }
      void send({ action: "finish", effort });
    }}>
      <fieldset className="workout-efforts">
        <legend className="sr-only">{copy.effortTitle}</legend>
        {efforts.map((level) => <label className="check" key={level}>
          <input type="radio" name="workout-effort" value={level} required checked={effort === level}
            onChange={() => setEffort(level)} />
          {copy.effortLabels[level - 1]}
        </label>)}
      </fieldset>
      <button className="button" disabled={busy}>{copy.save}</button>
    </form> : <>
      <p>{copy.noSets}</p>
      <button className="button" disabled={busy} onClick={() => send({ action: "finish" })}>{copy.save}</button>
    </>;
  } else if (status === "complete") {
    actions = <><p>{totalSets} <strong className="workout-number">{workout?.completed_sets ?? 0}</strong></p>{back}</>;
  } else if (status === "ready") {
    actions = <div className="workout-actions">
      <button className="button" disabled={busy} onClick={() => send({ action: "start" })}>{copy.start}</button>{back}
    </div>;
  } else if (status) {
    actions = <><p>{status === "rest_day" ? copy.restDay : status === "no_exercises" ? copy.noExercises : copy.noPlan}</p>{back}</>;
  } else {
    actions = error ? <button className="secondary" onClick={load}>{t.retry}</button> : <Notice>{t.loading}</Notice>;
  }

  return <Shell simple={simple} appChrome navigation={workout ? "workout" : undefined}><section className="panel narrow flow workout-panel" aria-busy={busy}>
    <h1 ref={heading} tabIndex={-1}>{title}</h1>
    {error && <Notice status="alert">{error}</Notice>}
    <div className={notice ? "notice" : "sr-only"} role="status">{notice}</div>
    {actions}
    {!simple && (status === "exercise" || status === "rest") && !urgent && !painStep && !alternatives && back}
  </section></Shell>;
}
