"use client";

import { useFitCopy } from "@/i18n/copy";
import Image from "next/image";
import { Link, useRouter } from "@/i18n/navigation";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { apiData, FitApiError, formatPlanDate, formatRestTime, previewWorkoutSwap, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { NavIcon, Notice, Shell } from "@/components/layout/shell";
import { ChangeOptions } from "../components/change-options";
import { WeekPlan } from "../components/week-plan";
import "../workout.css";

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
  const { t, locale } = useFitCopy();
  const copy = t.workout;
  const router = useRouter();
  const [workout, setWorkout] = useState<Workout>();
  const [profileId, setProfileId] = useState<string>();
  const [week, setWeek] = useState(false);
  const [plan, setPlan] = useState<components["schemas"]["Plan"] | null>();
  const [weekError, setWeekError] = useState("");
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
        browserApi.GET("/profiles/me"), browserApi.GET("/workouts/today", { params: { query: { preview: true } } }),
      ]);
      const me = apiData(profile);
      setProfileId(me.id);
      setSimple(me.ui_mode === "simple");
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

  // nnkienn: tải lộ trình khi mở Cả tuần, dùng phản hồi mới nhất khi chỉnh lịch
  async function loadWeek() {
    if (!profileId) return;
    setWeekError("");
    try {
      setPlan(apiData(await browserApi.GET("/plans/{profile_id}", { params: { path: { profile_id: profileId } } })));
    } catch (failure) {
      setWeekError(errorText(failure, t.setup.loadError));
    }
  }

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
  const number = new Intl.NumberFormat(locale);
  const dose = (rx: components["schemas"]["Prescription"]) => copy.prescription
    .replace("{sets}", number.format(rx.sets))
    .replace("{reps}", rx.rep_min === rx.rep_max ? number.format(rx.rep_min) : `${number.format(rx.rep_min)}–${number.format(rx.rep_max)}`);
  const back = <Link className="secondary" href="/app">{copy.back}</Link>;
  const title = urgent || status === "stopped" ? copy.stopped
    : painStep === "screen" ? copy.safetyQuestion : painStep === "location" ? copy.painPrompt
    : alternatives ? t.planEdit.replace
    : status === "rest" ? copy.rest : status === "exercise" && current ? current.name_vi
    : status === "effort" ? copy.effortTitle : status === "complete" ? copy.done : copy.title;
  const progressText = `${copy.exercise} ${number.format(workout?.exercise_number ?? 0)} ${copy.of} ${number.format(workout?.exercise_count ?? 0)}`;
  const nextLabel = workout?.exercise_number === workout?.exercise_count ? copy.endExercises : copy.next;
  const setsDone = current?.sets_completed ?? 0;
  const setsPlanned = Math.max(current?.prescription?.sets ?? 0, setsDone);
  // nnkienn: chấm hiệp của bài hiện tại, chấm vừa ghi nảy lên
  const setDots = <p className="fit-session-sets">
    <span>{setCount}</span>
    <strong>{number.format(setsDone)}{current?.prescription && <small>/{number.format(current.prescription.sets)}</small>}</strong>
    {setsPlanned > 0 && <span className="fit-session-dots" aria-hidden="true">
      {Array.from({ length: setsPlanned }, (_, index) => <i key={index} data-done={index < setsDone || undefined} />)}
    </span>}
  </p>;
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
    actions = simple ? <>
      <p className="workout-progress">{progressText}</p>
      <p>{current.explanation}</p>
      {steps && <ol className="workout-guide">{steps.map((step, index) => <li key={index}>{step}</li>)}</ol>}
      <p>{setCount} <strong className="workout-number">{setsDone}</strong></p>
      <div className="workout-actions">
        <button className="button" disabled={busy} onClick={() => send({ action: "record_set" })}>{copy.recordRound}</button>
        <button className="secondary" disabled={busy} onClick={() => setPainStep("screen")}>{copy.pain}</button>
      </div>
    </> : <>
      {current.prescription && <p className="fit-session-target">{dose(current.prescription)}</p>}
      {setDots}
      <p className="fit-session-tip">{current.explanation}</p>
      <button className="button fit-session-main" disabled={busy} onClick={() => send({ action: "record_set" })}>{copy.recordSet}</button>
      <div className="fit-session-more">
        <button className="secondary" disabled={busy} onClick={openSwap}>{t.planEdit.replace}</button>
        <button className="secondary" disabled={busy} onClick={() => send({ action: "next" })}>{nextLabel}</button>
      </div>
      <div className="fit-session-foot">
        <Link className="text-button" href={`/exercises/${encodeURIComponent(current.exercise_id)}`}>{t.exercise}</Link>
        <button className="danger-button" disabled={busy} onClick={() => setPainStep("screen")}>{copy.pain}</button>
      </div>
    </>;
  } else if (status === "rest" && current && workout?.rest_started_at) {
    const clock = formatRestTime(workout.rest_started_at, now);
    actions = simple ? <>
      <p className="workout-progress">{progressText}</p>
      <p>{current.name_vi}</p>
      <p className="workout-clock">{clock}</p>
      <p>{setCount} <strong className="workout-number">{setsDone}</strong></p>
      <div className="workout-actions">
        <button className="button" disabled={busy} onClick={() => send({ action: "resume" })}>{copy.resume}</button>
        <button className="secondary" disabled={busy} onClick={() => send({ action: "next" })}>{nextLabel}</button>
      </div>
    </> : <>
      <div className="fit-rest-clock"><span aria-hidden="true" /><span aria-hidden="true" /><time>{clock}</time></div>
      <p className="fit-session-sub">{current.name_vi}</p>
      {setDots}
      <button className="button fit-session-main" disabled={busy} onClick={() => send({ action: "resume" })}>{copy.resume}</button>
      <div className="fit-session-more">
        <button className="secondary" disabled={busy} onClick={openSwap}>{t.planEdit.replace}</button>
        <button className="secondary" disabled={busy} onClick={() => send({ action: "next" })}>{nextLabel}</button>
      </div>
    </>;
  } else if (status === "effort") {
    actions = workout?.completed_sets ? <form className="flow" onSubmit={(event) => {
      event.preventDefault();
      if (!effort) { setError(copy.chooseEffort); return; }
      void send({ action: "finish", effort });
    }}>
      <fieldset className="workout-efforts fit-effort">
        <legend className="sr-only">{copy.effortTitle}</legend>
        {efforts.map((level) => <label className="check" key={level} data-level={level}>
          <input type="radio" name="workout-effort" value={level} required checked={effort === level}
            onChange={() => setEffort(level)} />
          {!simple && <span className="fit-effort-meter" aria-hidden="true"><i /><i /><i /></span>}
          {copy.effortLabels[level - 1]}
        </label>)}
      </fieldset>
      <button className="button fit-session-main" disabled={busy}>{copy.save}</button>
    </form> : <>
      <p>{copy.noSets}</p>
      <button className="button fit-session-main" disabled={busy} onClick={() => send({ action: "finish" })}>{copy.save}</button>
    </>;
  } else if (status === "complete") {
    actions = simple ? <><p>{totalSets} <strong className="workout-number">{workout?.completed_sets ?? 0}</strong></p>{back}</>
      : <div className="fit-workout-done">
        <svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="23" /><path d="m15 27 7 7 15-15" /></svg>
        <p><strong>{number.format(workout?.completed_sets ?? 0)}</strong>{totalSets}</p>
      </div>;
  } else if (status === "ready") {
    actions = <div className="workout-actions">
      <button className="button" disabled={busy} onClick={() => send({ action: "start" })}>{copy.start}</button>{back}
    </div>;
  } else if (status) {
    actions = <><p>{status === "rest_day" ? copy.restDay : status === "no_exercises" ? copy.noExercises : copy.noPlan}</p>{back}</>;
  } else {
    actions = error ? <button className="secondary" onClick={load}>{t.retry}</button> : <Notice>{t.loading}</Notice>;
  }

  if (simple || !workout) {
    return <Shell simple={simple} appChrome navigation={workout ? "workout" : undefined}><section className="panel narrow flow workout-panel" aria-busy={busy}>
      <h1 ref={heading} tabIndex={-1}>{title}</h1>
      {error && <Notice status="alert">{error}</Notice>}
      <div className={notice ? "notice" : "sr-only"} role="status">{notice}</div>
      {actions}
    </section></Shell>;
  }

  const preview = workout.preview;
  const overview = !urgent && !painStep && !alternatives
    && (status === "ready" || status === "rest_day" || status === "no_exercises" || status === "no_plan" || status === "complete");
  const moving = !urgent && !painStep && !alternatives && (status === "exercise" || status === "rest");
  const credits = [...new Map((preview?.exercises ?? []).flatMap(item =>
    item.image_credit ? [[item.image_credit.source + item.image_credit.license_url, item.image_credit] as const] : [])).values()];

  // nnkienn: tab Tập luyện chế độ Tiêu chuẩn: xem trước buổi rồi vào thẻ bài hiện tại, mỗi bước một chuyển động
  return <Shell appChrome navigation="workout" screen="workout">
    <section className="fit-workout" data-view={overview ? "overview" : "session"} aria-busy={busy}>
      {overview ? <>
        <header className="fit-workout-hero">
          <Image src="/images/nyxara-fit-gym-workout.webp" alt="" fill sizes="(max-width: 700px) 100vw, 520px" preload />
          <Link className="fit-workout-history" href="/app/reports" aria-label={t.journal.reports}><NavIcon name="history" /></Link>
          <div className="fit-workout-hero-copy">
            <p>{formatPlanDate(workout.day, locale)}{preview && <> · {t.plan.session} {number.format(preview.session_number)}/{number.format(preview.session_count)}</>}</p>
            <h1 ref={heading} tabIndex={-1}>{title}</h1>
            {preview && <ul><li><NavIcon name="workout" />{t.dashboard.exerciseCount.replace("{count}", number.format(preview.exercises.length))}</li>
              <li>{t.profileForm.settings[preview.setting]}</li></ul>}
          </div>
        </header>
        <div className="fit-workout-switch" role="group" aria-label={t.dashboard.training} data-week={week || undefined}>
          <button type="button" className="segment-button" aria-pressed={!week} onClick={() => setWeek(false)}>{t.dashboard.today}</button>
          <button type="button" className="segment-button" aria-pressed={week} onClick={() => {
            setWeek(true);
            if (!week) void loadWeek();
          }}>{copy.wholeWeek}</button>
        </div>
        {error && <Notice status="alert">{error}</Notice>}
        {notice && <Notice>{notice}</Notice>}
        {week ? (weekError ? <div className="flow"><Notice status="alert">{weekError}</Notice><button className="secondary" onClick={loadWeek}>{t.retry}</button></div>
          : plan && profileId ? <WeekPlan plan={plan} profileId={profileId} today={workout.day} onChange={next => { setPlan(next); void load(); }} />
          : <Notice>{plan === null ? t.plan.empty : t.loading}</Notice>) : status === "ready" && preview ? <>
          <ol className="fit-workout-exercises" aria-label={copy.title}>
            {preview.exercises.map((item, index) => <li key={`${item.exercise_id}-${index}`} style={{ "--i": index } as CSSProperties}>
              <Link href={`/exercises/${encodeURIComponent(item.exercise_id)}`} className="fit-workout-exercise">
                <span className="fit-workout-thumbnail">
                  {item.image_url ? <Image src={`/api${item.image_url}`} alt="" width={72} height={72} unoptimized /> : <NavIcon name="workout" />}
                  <b aria-hidden="true">{number.format(index + 1)}</b>
                </span>
                <span><strong>{item.name_vi}</strong>{item.prescription && <small>{dose(item.prescription)}</small>}</span>
                <NavIcon name="back" />
              </Link>
            </li>)}
          </ol>
          {credits.length > 0 && <p className="fit-workout-credit">{t.guide.illustration}:{credits.map(credit => <span key={credit.source + credit.license_url}>
            {" "}<a href={credit.source} target="_blank" rel="noreferrer">{credit.author}</a>{" · "}
            <a href={credit.license_url} target="_blank" rel="noreferrer">{t.guide.license}</a></span>)}</p>}
          <div className="fit-workout-dock"><button className="button" disabled={busy} onClick={() => send({ action: "start" })}>
            <NavIcon name="play" />{copy.startTraining}
          </button></div>
        </> : <div className="panel flow fit-workout-state" data-status={status}>{actions}</div>}
      </> : <div className="panel fit-session" data-status={painStep ? "pain" : alternatives ? "swap" : urgent ? "stopped" : status}
        key={`${status}-${current?.exercise_id ?? ""}-${painStep ?? ""}-${alternatives ? 1 : 0}`}>
        {moving && <div className="fit-session-track">
          <span>{progressText}</span>
          <ol aria-hidden="true">{Array.from({ length: workout.exercise_count ?? 0 }, (_, index) =>
            <li key={index} data-state={index + 1 < (workout.exercise_number ?? 0) ? "done" : index + 1 === workout.exercise_number ? "current" : undefined} />)}</ol>
        </div>}
        <h1 ref={heading} tabIndex={-1}>{title}</h1>
        {error && <Notice status="alert">{error}</Notice>}
        <div className={notice ? "notice" : "sr-only"} role="status">{notice}</div>
        {actions}
      </div>}
    </section>
  </Shell>;
}
