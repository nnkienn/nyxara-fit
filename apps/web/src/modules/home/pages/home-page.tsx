"use client";

import { useFitCopy } from "@/i18n/copy";
import Image from "next/image";
import { Link, useRouter } from "@/i18n/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { apiData, FitApiError, planReviewDetails, type components, type Locale } from "@nyxara-fit/shared";
import { ExerciseQuestions } from "@/modules/exercises/pages/exercise-questions";
import { AuthPanel } from "@/modules/auth/components/auth-panel";
import { browserApi, errorText } from "@/client/api";
import { CoachIntro } from "@/modules/health/components/coach-chat";
import { ConsentForm, ProfileForm, ScreeningForm } from "@/modules/health/components/health-forms";
import { PlanBuildStatus } from "@/modules/health/components/plan-build-status";
import { Notice, Shell } from "@/components/layout/shell";
import fitMascot from "../../../../../../packages/shared/assets/fit-mascot.png";

type HealthStatus = components["schemas"]["HealthStatus"];
type Plan = components["schemas"]["Plan"];
type Targets = components["schemas"]["Targets"];
type Profile = components["schemas"]["ProfileResponse"];
type Snapshot = {
  profile: Profile;
  health: HealthStatus;
  plan: Plan | null;
  targets?: Targets;
  planError?: string;
  targetError?: string;
};

const setupStep = { consent: 0, profile: 1, screening: 2 } as const;

// nnkienn: giữ ngày lịch đúng với giá trị từ backend
function labelDate(value: string, locale: Locale) {
  return new Intl.DateTimeFormat(locale, {
    weekday: "long", day: "2-digit", month: "2-digit", timeZone: "UTC",
  }).format(new Date(value + "T00:00:00Z"));
}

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

// nnkienn: ưu tiên buổi hôm nay, giữ lịch và mục tiêu dinh dưỡng trong các nhóm riêng
function Dashboard({ plan, targets, targetError }: { plan: Plan; targets?: Targets; targetError?: string }) {
  const { t, locale } = useFitCopy();
  const questions = useRef<HTMLDetailsElement>(null);
  const today = plan.today_session;
  const hasWorkout = !!today?.items.length;
  return <div className="fit-dashboard">
    <CoachIntro title={t.dashboard.title} hint={t.coach.dashboard} />
    <section className="dashboard-today">
      <div className="dashboard-today-copy">
        <h2>{t.workout.title}</h2>
        {today && <time dateTime={today.day}>{labelDate(today.day, locale)}</time>}
        <p>{hasWorkout ? t.dashboard.todayHint : today ? t.workout.noExercises : t.workout.restDay}</p>
        <div className="actions">
          {hasWorkout ? <Link className="button" href="/app/workout">{t.workout.open}</Link>
            : <a className="secondary" href="#fit-week">{t.dashboard.viewWeek}</a>}
          <a className="dashboard-assistant-link" href="#fit-assistant" onClick={() => {
            if (questions.current) questions.current.open = true;
          }}>{t.coach.askAi}</a>
        </div>
      </div>
      <div className="dashboard-today-photo">
        <Image src="/images/nyxara-fit-gym-workout.webp" alt="" fill sizes="(min-width: 760px) 42vw, 100vw" />
      </div>
    </section>
    <div className="dashboard-columns">
      <section className="panel dashboard-week" id="fit-week">
        <header className="dashboard-section-header">
          <h2>{t.plan.title}</h2>
          <p>{t.plan.from} <time dateTime={plan.week_start}>{labelDate(plan.week_start, locale)}</time></p>
        </header>
        {plan.sessions.map((session) => <details className="dashboard-session" key={session.day}>
          <summary>
            <time dateTime={session.day}>{labelDate(session.day, locale)}</time>
            <span>{t.dashboard.exerciseCount.replace("{count}", String(session.items.filter(item => item.exercise_id).length))}</span>
          </summary>
          <ul>{session.items.map((item, index) => <li key={`${item.pattern}-${index}`}>
            <p className="dashboard-pattern">{t.plan.patterns[item.pattern]}</p>
            {item.exercise_id && <Link href={`/exercises/${encodeURIComponent(item.exercise_id)}`}>{item.name_vi}</Link>}
            <p>{item.explanation}</p>
          </li>)}</ul>
        </details>)}
      </section>
      <aside className="dashboard-side">
        {(targets || targetError) && <section className="panel dashboard-targets">
          <h2>{t.plan.targets}</h2>
          {targets && <dl className="metrics">
            <div><dt>{t.plan.calories}</dt><dd>{targets.calories} <small>{t.plan.calorieUnit}</small></dd></div>
            <div><dt>{t.plan.protein}</dt><dd>{targets.protein_g} <small>{t.plan.gram}</small></dd></div>
            <div><dt>{t.plan.fat}</dt><dd>{targets.fat_g} <small>{t.plan.gram}</small></dd></div>
            <div><dt>{t.plan.carbs}</dt><dd>{targets.carb_g} <small>{t.plan.gram}</small></dd></div>
          </dl>}
          {targetError && <Notice status="alert">{targetError}</Notice>}
        </section>}
        <details className="panel dashboard-questions" id="fit-assistant" ref={questions} tabIndex={-1}>
          <summary>{t.coach.askAi}</summary>
          <p className="muted">{t.coach.askHint}</p>
          <ExerciseQuestions embedded />
        </details>
      </aside>
    </div>
  </div>;
}

// nnkienn: chuyển bước theo API, phân biệt lộ trình trống với lỗi tải dữ liệu
export default function FitPage() {
  const { t, easy, locale } = useFitCopy();
  const router = useRouter();
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [view, setView] = useState<"home" | "settings">("home");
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
  const screen = `${view}:${edit ?? stage}:${verify}:${creating}:${planReady}:${Boolean(plan)}`;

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
      if (health.stage === "ready") {
        try {
          next.plan = apiData(await browserApi.GET("/plans/{profile_id}", { params }));
        } catch (failure) {
          if (failure instanceof FitApiError && failure.status === 401) throw failure;
          next.planError = errorText(failure, t.setup.loadError);
        }
        if (next.plan && me.ui_mode === "standard") {
          try {
            next.targets = apiData(await browserApi.GET("/targets/{profile_id}", { params }));
          } catch (failure) {
            next.targetError = errorText(failure, t.setup.targetError);
          }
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
  }, [router, t]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { content.current?.querySelector("h1")?.focus(); }, [screen]);

  // nnkienn: lưu kết quả tạo lộ trình trước, tải mục tiêu dinh dưỡng riêng sau đó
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
      if (!simple) {
        try {
          const targets = apiData(await browserApi.GET("/targets/{profile_id}", { params }));
          setSnapshot(current => current && { ...current, targets, targetError: undefined });
        } catch (failure) {
          const targetError = errorText(failure, t.setup.targetError);
          setSnapshot(current => current && { ...current, targetError });
        }
      }
    } catch (failure) {
      if (failure instanceof FitApiError && failure.status === 401) router.replace("/login");
      setError(errorText(failure, t.setup.createError));
    } finally {
      setCreating(false);
      writing.current = false;
    }
  }

  // nnkienn: thu hồi phiên và rời màn cá nhân khi đăng xuất
  async function logout() {
    setBusy(true);
    setError("");
    try {
      apiData(await browserApi.POST("/auth/logout"));
      setSnapshot(undefined);
      router.replace("/");
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  // nnkienn: lưu chế độ hiển thị vào cùng hồ sơ được app sử dụng
  async function changeMode() {
    if (!profile || !window.confirm(t.entry.confirmMode)) return;
    setBusy(true);
    setError("");
    try {
      apiData(await browserApi.PATCH("/profiles/{profile_id}", {
        params: { path: { profile_id: profile.id } },
        body: { ui_mode: simple ? "standard" : "simple" },
      }));
      await load();
      setView("home");
    } catch (failure) {
      setError(errorText(failure, t.error));
      setBusy(false);
    }
  }

  let body;
  if (!profile || !status) {
    body = <section className="panel setup-card flow">
      <h1 tabIndex={-1}>{t.home}</h1>
      {error ? <><Notice status="alert">{error}</Notice><button className="button" onClick={load}>{t.retry}</button></>
        : <Notice>{t.loading}</Notice>}
    </section>;
  } else if (view === "settings") {
    body = <section className="panel setup-card flow">
      <h1 tabIndex={-1}>{easy.settings}</h1>
      {error && <Notice status="alert">{error}</Notice>}
      <p>{simple ? t.entry.simple : t.entry.standard}</p>
      {!simple && status.recommended_ui_mode === "simple" && <p>{t.entry.recommendedSimple}</p>}
      <button className="button" disabled={busy} onClick={changeMode}>{t.entry.changeMode}</button>
      <Link className="secondary" href="/account/security">{t.security.title}</Link>
      {!simple && <button className="secondary" disabled={busy} onClick={logout}>{t.logout}</button>}
    </section>;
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
      <Dashboard plan={plan} targets={snapshot?.targets} targetError={snapshot?.targetError} />
      <div className="actions">
        <button className="secondary" disabled={busy} onClick={() => setEdit("profile")}>{t.profileForm.edit}</button>
        <button className="secondary" disabled={busy} onClick={() => setEdit("screening")}>{t.screening.repeat}</button>
      </div>
    </div>;
  }

  return <Shell simple={simple} appChrome actions={profile && (
    edit ? <button className="secondary" disabled={busy} onClick={() => {
      setError(""); setEdit(undefined);
    }}>{t.setup.cancelEdit}</button>
      : <button className="secondary" disabled={busy || creating} onClick={() => {
        setError(""); setView(view === "settings" ? "home" : "settings");
      }}>{view === "settings" ? easy.back : easy.settings}</button>
  )}><div ref={content}>{body}</div></Shell>;
}
