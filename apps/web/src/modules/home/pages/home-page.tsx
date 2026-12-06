"use client";

import { useFitCopy } from "@/i18n/copy";
import { localizedPaths } from "@/app/localized-paths";
import Image from "next/image";
import { Link, useRouter } from "@/i18n/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { apiData, FitApiError, formatPlanDate, planReviewDetails, type components } from "@nyxara-fit/shared";
import { ExerciseQuestions } from "@/modules/exercises/pages/exercise-questions";
import { AuthPanel } from "@/modules/auth/components/auth-panel";
import { browserApi, errorText } from "@/client/api";
import { CoachIntro } from "@/modules/health/components/coach-chat";
import { ConsentForm, ProfileForm, ScreeningForm } from "@/modules/health/components/health-forms";
import { PlanBuildStatus } from "@/modules/health/components/plan-build-status";
import { WeekPlan } from "@/modules/workout/components/week-plan";
import { Notice, Shell } from "@/components/layout/shell";
import { LanguageSwitch } from "@/components/layout/language-switch";
import { SettingsLayout, SignOutButton } from "@/modules/account/components/settings-layout";
import { AIPreferences } from "@/modules/account/components/ai-preferences";
import { WorkoutReminders } from "@/modules/account/components/workout-reminders";
import fitMascot from "../../../../../../packages/shared/assets/fit-mascot.png";

type HealthStatus = components["schemas"]["HealthStatus"];
type Plan = components["schemas"]["Plan"];
type DailyMeals = components["schemas"]["DailyMeals"];
type TodayWorkout = components["schemas"]["TodayWorkout"];
type Profile = components["schemas"]["ProfileResponse"];
type Snapshot = {
  profile: Profile;
  health: HealthStatus;
  plan: Plan | null;
  planError?: string;
};

const setupStep = { consent: 0, profile: 1, screening: 2 } as const;

// nnkienn: chỉ rõ bước thiết lập hiện tại và số bước còn lại
function PlanSetup({ step, children }: { step: number; children: ReactNode }) {
  const { t } = useFitCopy();
  return <div className="plan-setup">
    <div className="setup-rail">
      <nav aria-label={t.setup.title} className="setup-nav">
        <p aria-hidden="true">{t.setup.title}</p>
        <ol className="setup-progress">
          {t.setup.steps.map((label, index) => {
            const done = index < step;
            return <li key={label} className={done ? "is-done" : undefined} aria-current={index === step ? "step" : undefined}>
              <span className="setup-step-marker" aria-hidden="true">{done ? "✓" : index + 1}</span><span>{label}</span>
            </li>;
          })}
        </ol>
      </nav>
      <div className="setup-guide">
        <Image src={fitMascot} alt="" sizes="(max-width: 759px) 52px, 175px" />
        <p>{t.coach.name}</p>
      </div>
    </div>
    <div className="setup-main flow">{children}</div>
  </div>;
}

// nnkienn: đặt trạng thái buổi tập và mục tiêu dinh dưỡng thật lên đầu tổng quan
function Dashboard({ plan, profileId, onPlanChange }: {
  plan: Plan; profileId: string; onPlanChange: (plan: Plan | null) => void;
}) {
  const { t, locale } = useFitCopy();
  const questions = useRef<HTMLDetailsElement>(null);
  const [today, setToday] = useState<TodayWorkout>();
  const [nutrition, setNutrition] = useState<DailyMeals>();
  const [workoutError, setWorkoutError] = useState("");
  const [targetError, setTargetError] = useState("");
  const number = new Intl.NumberFormat(locale);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setToday(undefined);
    setWorkoutError("");
    void browserApi.GET("/workouts/today", { signal }).then(apiData).then(workout => {
      if (!signal.aborted) setToday(workout);
    }).catch((failure: unknown) => {
      if (!signal.aborted) setWorkoutError(errorText(failure, t.dashboard.workoutLoadError));
    });
    return () => controller.abort();
  }, [plan.id, plan.revision, t]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setTargetError("");
    void browserApi.GET("/meals/today", { params: { query: { limit: 1 } }, signal })
      .then(apiData).then(goals => {
        if (!signal.aborted) setNutrition(goals);
      }).catch((failure: unknown) => {
        if (!signal.aborted) setTargetError(errorText(failure, t.setup.targetError));
      });
    return () => controller.abort();
  }, [profileId, plan.revision, t]);

  const workoutCopy: Record<TodayWorkout["status"], { hint: string; action: string; href: string }> = {
    no_plan: { hint: t.workout.noPlan, action: t.dashboard.viewWeek, href: "#fit-week" },
    rest_day: { hint: t.workout.restDay, action: t.dashboard.viewWeek, href: "#fit-week" },
    no_exercises: { hint: t.workout.noExercises, action: t.dashboard.viewWeek, href: "#fit-week" },
    ready: { hint: t.dashboard.todayHint, action: t.workout.open, href: "/app/workout" },
    exercise: { hint: t.dashboard.workoutInProgress, action: t.dashboard.continueWorkout, href: "/app/workout" },
    rest: { hint: t.workout.rest, action: t.dashboard.continueWorkout, href: "/app/workout" },
    effort: { hint: t.workout.effortTitle, action: t.dashboard.continueWorkout, href: "/app/workout" },
    complete: { hint: t.workout.done, action: t.dashboard.viewWorkout, href: "/app/workout" },
    stopped: { hint: t.workout.stopped, action: t.dashboard.viewWorkout, href: "/app/workout" },
  };
  const activity = today && workoutCopy[today.status];
  const macros = [
    { label: t.plan.protein, key: "protein_g" }, { label: t.plan.carbs, key: "carb_g" }, { label: t.plan.fat, key: "fat_g" },
  ] as const;

  return <div className="fit-dashboard">
    <header className="dashboard-header">
      <div className="fit-settings-heading"><h1 tabIndex={-1}>{t.dashboard.title}</h1><p>{t.dashboard.subtitle}</p></div>
      <nav aria-label={t.dashboard.title} className="dashboard-shortcuts">
        <a href="#fit-today">{t.dashboard.training}</a>
        <a href="#fit-nutrition">{t.dashboard.nutrition}</a>
        <a href="#fit-week">{t.dashboard.viewWeek}</a>
        <a href="#fit-assistant" onClick={() => {
          if (questions.current) questions.current.open = true;
        }}>{t.dashboard.askFit}</a>
      </nav>
    </header>
    <div className="dashboard-columns dashboard-overview">
      <section className="dashboard-today" id="fit-today" aria-labelledby="fit-today-title">
        <h2 id="fit-today-title">{t.workout.title}</h2>
        {today && <time dateTime={today.day}>{formatPlanDate(today.day, locale)}</time>}
        {activity && <>
          <p>{activity.hint}</p>
          {today?.exercise && <p className="dashboard-current-exercise">{today.exercise.name_vi}</p>}
          {today?.status === "ready" && today.exercise_count !== undefined &&
            <p>{t.dashboard.exerciseCount.replace("{count}", number.format(today.exercise_count))}</p>}
          {today?.status === "complete" && today.completed_sets !== undefined &&
            <p>{t.workout.totalSets} · {number.format(today.completed_sets)}</p>}
        </>}
        {workoutError && <Notice status="alert">{workoutError}</Notice>}
        {!activity && !workoutError && <p role="status">{t.loading}</p>}
        {(activity || workoutError) && <div className="dashboard-today-actions">
          {activity?.href === "#fit-week"
            ? <a className="button" href="#fit-week">{activity.action}</a>
            : <Link className="button" href={activity?.href ?? "/app/workout"}>{activity?.action ?? t.workout.open}</Link>}
        </div>}
      </section>
      <section className="panel dashboard-targets" id="fit-nutrition" aria-labelledby="fit-nutrition-title">
        <header className="dashboard-section-header">
          <h2 id="fit-nutrition-title">{t.dashboard.nutrition}</h2>
          <p>{t.plan.targets}</p>
        </header>
        {nutrition && <dl className="dashboard-metrics">
          <div><dt>{t.dashboard.calorieGoal}</dt><dd>{number.format(nutrition.calorie_target)} <small>{t.plan.calorieUnit}</small></dd>
            <p className="muted">{t.journal.consumed} {number.format(nutrition.consumed_calories)} · {t.journal.remaining} {number.format(nutrition.remaining_calories)} {t.plan.calorieUnit}</p>
          </div>
          {macros.map(({ label, key }) => {
            const target = nutrition.macro_targets[key];
            return <div key={key}><dt>{label}</dt><dd>{target == null ? "—" : <>{number.format(target)} <small>{t.plan.gram}</small></>}</dd></div>;
          })}
        </dl>}
        {targetError && <Notice status="alert">{targetError}</Notice>}
        {!nutrition && !targetError && <p className="muted" role="status">{t.loading}</p>}
        <div className="actions">
          <Link className="secondary" href="/app/journal">{t.journal.title}</Link>
          <a className="dashboard-guide-link" href={localizedPaths.guide[locale] + "#calo-va-khau-phan"}>{t.entry.nutrition.readGuide}</a>
        </div>
      </section>
    </div>

    <div className="dashboard-columns">
      <WeekPlan plan={plan} profileId={profileId} today={today?.day} onChange={onPlanChange} />
      <details className="panel dashboard-questions" id="fit-assistant" ref={questions} tabIndex={-1}>
        <summary><Image src={fitMascot} alt="" width={36} height={36} />{t.coach.askAi}</summary>
        <p className="muted">{t.coach.askHint}</p>
        <ExerciseQuestions embedded />
      </details>
    </div>
  </div>;
}

// nnkienn: chuyển bước theo API, phân biệt lộ trình trống với lỗi tải dữ liệu
export default function FitPage({ settings = false }: { settings?: boolean }) {
  const { t, easy, locale } = useFitCopy();
  const router = useRouter();
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [family, setFamily] = useState(false);
  const [familyError, setFamilyError] = useState("");
  const [familyAttempt, setFamilyAttempt] = useState(0);
  const [simpleAccount, setSimpleAccount] = useState(false);
  const [edit, setEdit] = useState<"profile" | "screening">();
  const [verify, setVerify] = useState(false);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [planReady, setPlanReady] = useState(false);
  const [error, setError] = useState("");
  const content = useRef<HTMLDivElement>(null);
  const writing = useRef(false);
  const profile = snapshot?.profile;
  const status = snapshot?.health;
  const plan = snapshot?.plan;
  const simple = profile?.ui_mode === "simple";
  const stage = status?.stage;
  const screen = `${settings}:${simpleAccount}:${edit ?? stage}:${verify}:${creating}:${planReady}:${Boolean(plan)}`;

  // nnkienn: chỉ hiển thị bước mới sau khi đọc đủ dữ liệu cho bước đó
  const load = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const entry = apiData(await browserApi.GET("/auth/session"));
      if (entry.destination !== "/app") {
        router.replace(entry.destination);
        return;
      }
      const me = apiData(await browserApi.GET("/profiles/me"));
      const params = { path: { profile_id: me.id } };
      const health = apiData(await browserApi.GET("/profiles/{profile_id}/health", { params }));
      const next: Snapshot = { profile: me, health, plan: null };
      if (!settings && health.stage === "ready") {
        try {
          next.plan = apiData(await browserApi.GET("/plans/{profile_id}", { params }));
        } catch (failure) {
          if (failure instanceof FitApiError && failure.status === 401) throw failure;
          next.planError = errorText(failure, t.setup.loadError);
        }
      }
      setSnapshot(next);
      setEdit(undefined);
      setVerify(false);
    } catch (failure) {
      if (failure instanceof FitApiError && failure.status === 401) {
        setSnapshot(undefined);
        router.replace("/login");
      } else {
        setError(errorText(failure, t.error));
      }
    } finally {
      setBusy(false);
    }
  }, [router, settings, t]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { content.current?.querySelector("h1")?.focus(); }, [screen]);
  const settingsProfileId = settings && !simple ? profile?.id : undefined;
  useEffect(() => {
    setFamily(false);
    setFamilyError("");
    if (!settingsProfileId) return;
    const controller = new AbortController();
    void browserApi.GET("/profiles/{profile_id}/family-access", {
      params: { path: { profile_id: settingsProfileId } }, signal: controller.signal,
    }).then(result => {
      if (controller.signal.aborted || result.response.status === 403) return;
      apiData(result);
      setFamily(true);
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted) setFamilyError(errorText(failure, t.error));
    });
    return () => controller.abort();
  }, [familyAttempt, settingsProfileId, t.error]);

  // nnkienn: mở màn xác nhận ngay khi API đã lưu lộ trình
  async function generate() {
    if (!profile || writing.current) return;
    writing.current = true;
    setCreating(true);
    setError("");
    const params = { path: { profile_id: profile.id } };
    try {
      const saved = apiData(await browserApi.POST("/plans/{profile_id}", { params }));
      setSnapshot(current => current && { ...current, plan: saved });
      setPlanReady(true);
    } catch (failure) {
      if (failure instanceof FitApiError && failure.status === 401) router.replace("/login");
      setError(errorText(failure, t.setup.createError));
    } finally {
      setCreating(false);
      writing.current = false;
    }
  }

  // nnkienn: lưu chế độ hiển thị vào cùng hồ sơ được app sử dụng
  async function changeMode() {
    if (!profile || !window.confirm(t.entry.confirmMode)) return;
    setBusy(true);
    setError("");
    try {
      const saved = apiData(await browserApi.PATCH("/profiles/{profile_id}", {
        params: { path: { profile_id: profile.id } },
        body: { ui_mode: simple ? "standard" : "simple" },
      }));
      setSnapshot(current => current && { ...current, profile: saved });
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  let body;
  if (!profile || !status) {
    body = <section className="panel setup-card flow">
      <h1 tabIndex={-1}>{settings ? easy.settings : t.home}</h1>
      {error ? <><Notice status="alert">{error}</Notice><button className="button" onClick={load}>{t.retry}</button></>
        : <Notice>{t.loading}</Notice>}
    </section>;
  } else if (settings && !edit) {
    body = simple ? <section className="panel setup-card flow">
      <h1 tabIndex={-1}>{simpleAccount ? t.settings.account : easy.settings}</h1>
      {error && <Notice status="alert">{error}</Notice>}
      {simpleAccount ? <>
        <Link className="secondary" href="/account/security">{t.security.title}</Link>
        <SignOutButton />
      </> : <>
        <p>{t.entry.simple}</p>
        <button className="button" disabled={busy} onClick={changeMode}>{t.entry.changeMode}</button>
        <button className="secondary" type="button" onClick={() => setSimpleAccount(true)}>{t.settings.account}</button>
      </>}
    </section> : <SettingsLayout section="overview" title={easy.settings} description={t.settings.description} family={family}>
      {error && <Notice status="alert">{error}</Notice>}
      {(stage === "ready" || stage === "stopped") && <section className="fit-setting-group" aria-labelledby="fit-settings-health">
        <h2 id="fit-settings-health">{t.profile}</h2>
        <div className="fit-setting-list">
          <button className="fit-setting-row" type="button" onClick={() => setEdit("profile")}>
            <span><strong>{t.profileForm.edit}</strong><small>{t.settings.profileHint}</small></span><span aria-hidden="true">›</span>
          </button>
          <button className="fit-setting-row" type="button" onClick={() => setEdit("screening")}>
            <span><strong>{t.settings.screening}</strong><small>{t.settings.screeningHint}</small></span><span aria-hidden="true">›</span>
          </button>
        </div>
      </section>}
      <section className="fit-setting-group" aria-labelledby="fit-settings-display">
        <h2 id="fit-settings-display">{t.settings.preferences}</h2>
        <div className="fit-setting-list">
          <div className="fit-setting-row">
            <span><strong>{t.settings.appearance}</strong><small>{t.entry.standard}</small>
              {status.recommended_ui_mode === "simple" && <small>{t.entry.recommendedSimple}</small>}</span>
            <button className="secondary" type="button" disabled={busy} onClick={changeMode}>{t.entry.changeMode}</button>
          </div>
          <div className="fit-setting-row"><strong>{t.settings.language}</strong><LanguageSwitch full /></div>
        </div>
      </section>
      <section className="fit-setting-group" aria-labelledby="fit-settings-account">
        <h2 id="fit-settings-account">{t.settings.account}</h2>
        <div className="fit-setting-list">
          <Link className="fit-setting-row" href="/account/security">
            <span><strong>{t.security.title}</strong><small>{t.settings.securityHint}</small></span><span aria-hidden="true">›</span>
          </Link>
          {family && <Link className="fit-setting-row" href="/account/family">
            <span><strong>{t.security.family}</strong><small>{t.settings.familyHint}</small></span><span aria-hidden="true">›</span>
          </Link>}
          <SignOutButton asRow />
        </div>
        {familyError && <><Notice status="alert">{familyError}</Notice>
          <button className="secondary" onClick={() => setFamilyAttempt(current => current + 1)}>{t.retry}</button></>}
      </section>
      {stage !== "verify_email" && <><WorkoutReminders key={profile.id} profileId={profile.id} /><AIPreferences /></>}
      <section className="fit-setting-group" aria-labelledby="fit-settings-help">
        <h2 id="fit-settings-help">{t.settings.help}</h2>
        <div className="fit-setting-list">
          <a className="fit-setting-row" href={localizedPaths.guide[locale]}><strong>{t.entry.guide}</strong><span aria-hidden="true">›</span></a>
        </div>
      </section>
    </SettingsLayout>;
  } else if (stage === "verify_email") {
    body = verify ? <AuthPanel locale={locale} signedIn={load} initialMode="register" />
      : <section className="panel setup-card flow">
        <CoachIntro title={t.verify} hint={t.coach.checkEmail} /><p>{t.verificationRequired}</p>
        <button className="button" onClick={() => setVerify(true)}>{t.sendVerification}</button>
      </section>;
  } else if (edit || stage === "consent" || stage === "profile" || stage === "screening") {
    const form = <>{error && <Notice status="alert">{error}</Notice>}
      {edit === "profile" || stage === "profile"
        ? <ProfileForm id={profile.id} previous={status.health} onSaved={load} simple={simple} />
        : edit === "screening" || stage === "screening"
          ? <ScreeningForm id={profile.id} onSaved={load} />
          : <ConsentForm id={profile.id} version={status.consent_version} onSaved={load} />}
    </>;
    body = !edit && (stage === "consent" || stage === "profile" || stage === "screening")
      ? <PlanSetup step={setupStep[stage]}>{form}</PlanSetup> : form;
  } else if (stage === "stopped") {
    body = <section className="panel setup-card flow">
      <h1 tabIndex={-1}>{t.plan.stopped}</h1>
      {status.screening && <Notice status="alert">{status.screening.advice}</Notice>}
      <button className="button" onClick={() => setEdit("screening")}>{t.screening.repeat}</button>
    </section>;
  } else if (snapshot?.planError) {
    body = <section className="panel setup-card flow">
      <h1 tabIndex={-1}>{t.plan.title}</h1>
      <Notice status="alert">{snapshot.planError}</Notice>
      <button className="button" disabled={busy} onClick={load}>{busy ? t.loading : t.retry}</button>
    </section>;
  } else if ((creating && !plan) || (planReady && plan)) {
    body = <PlanBuildStatus onOpen={plan ? () => setPlanReady(false) : undefined} />;
  } else if (!plan) {
    body = <section className="panel setup-card setup-wizard plan-review flow">
      <header className="setup-heading"><h1 tabIndex={-1}>{t.setup.ready}</h1></header>
      {status.health && <dl className="plan-preview">
        {planReviewDetails(t, status.health).map(({ label, value }) =>
          <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>}
      {status.screening?.result === "caution" && <Notice>{status.screening.advice}</Notice>}
      {error && <Notice status="alert">{error}</Notice>}
      <div className="plan-review-actions">
        <button className="button" disabled={busy} onClick={generate}>{simple ? easy.makePlan : t.plan.create}</button>
        {!simple && <button className="secondary" disabled={busy} onClick={() => setEdit("profile")}>{t.profileForm.edit}</button>}
      </div>
    </section>;
  } else if (simple) {
    body = <section className="panel setup-card flow">
      <CoachIntro title={easy.home} hint={t.coach.simpleDashboard} />
      {status.screening?.result === "caution" && <Notice>{status.screening.advice}</Notice>}
      {plan.today_session?.items.length ? <Link className="button" href="/app/workout">{t.workout.open}</Link>
        : <p>{plan.today_session ? easy.noExercise : easy.rest}</p>}
    </section>;
  } else {
    body = <div className="flow">
      {status.screening?.result === "caution" && <Notice>{status.screening.advice}</Notice>}
      {error && <Notice status="alert">{error}</Notice>}
      <Dashboard key={plan.id} plan={plan} profileId={profile.id}
        onPlanChange={updated => setSnapshot(current => current?.profile.id === profile.id
          ? { ...current, plan: updated } : current)} />
    </div>;
  }

  return <Shell simple={simple} appChrome navigation={profile && !edit && (settings || plan) ? (settings ? "settings" : "today") : undefined} actions={profile && (
    edit ? <button className="secondary" disabled={busy} onClick={() => {
      setError(""); setEdit(undefined);
    }}>{settings ? easy.settings : t.setup.cancelEdit}</button>
      : simple && simpleAccount ? <button className="secondary" type="button" onClick={() => setSimpleAccount(false)}>{easy.back}</button>
        : simple || (!settings && !plan) ? <Link className="secondary" href={settings ? "/app" : "/account"}>
          {settings ? easy.back : easy.settings}
        </Link> : undefined
  )}><div ref={content}>{body}</div></Shell>;
}
