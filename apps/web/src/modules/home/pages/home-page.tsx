"use client";

import { useFitCopy } from "@/i18n/copy";
import { localizedPaths } from "@/app/localized-paths";
import Image from "next/image";
import { Link, useRouter } from "@/i18n/navigation";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { apiData, FitApiError, formatPlanDate, planReviewDetails, shiftCalendarDay, todayAction, waterProgressData, type components } from "@nyxara-fit/shared";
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
import { AppearanceSettings } from "@/modules/account/components/appearance-settings";
import fitMascot from "../../../../../../packages/shared/assets/fit-mascot.png";
import { NutritionSummary } from "@/modules/journal/components/nutrition-summary";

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
const workoutPhotos = ["training", "run", "stretch"] as const;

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
        <Image src={fitMascot} alt="" loading="eager" sizes="(max-width: 759px) 52px, 175px" />
        <p>{t.coach.name}</p>
      </div>
    </div>
    <div className="setup-main flow">{children}</div>
  </div>;
}

// nnkienn: trình chiếu ba ảnh và tôn trọng cài đặt giảm chuyển động
function WorkoutPhotos() {
  const { t, locale } = useFitCopy();
  const [slide, setSlide] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [reduced, setReduced] = useState(true);
  const [hover, setHover] = useState(false);
  const number = new Intl.NumberFormat(locale);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(preference.matches);
    sync();
    preference.addEventListener("change", sync);
    return () => preference.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (reduced || !playing || hover) return;
    const timer = window.setInterval(() => setSlide(current => (current + 1) % workoutPhotos.length), 6200);
    return () => window.clearInterval(timer);
  }, [playing, reduced, hover]);

  return <div className="dashboard-media" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
    <div className="dashboard-today-art" aria-hidden="true">
      {workoutPhotos.map((photo, index) => <Image key={photo} data-active={slide === index}
        src={`/images/dashboard-${photo}.webp`} alt="" fill loading={index === 0 ? "eager" : "lazy"}
        sizes="(max-width: 800px) 62vw, 390px" />)}
    </div>
    <div className="dashboard-slide-controls" role="group" aria-label={t.dashboard.photos}>
      {!reduced && <button type="button" className="icon-button" aria-label={playing ? t.dashboard.pausePhotos : t.dashboard.playPhotos}
        onClick={() => setPlaying(current => !current)}><span aria-hidden="true">{playing ? "Ⅱ" : "▶"}</span></button>}
      {workoutPhotos.map((photo, index) => <button key={photo} type="button" className="icon-button"
        aria-current={slide === index ? "true" : undefined} aria-label={t.dashboard.selectPhoto.replace("{number}", number.format(index + 1))}
        onFocus={() => setPlaying(false)} onClick={() => { setSlide(index); setPlaying(false); }}><span className="dashboard-slide-dot" /></button>)}
    </div>
  </div>;
}

// nnkienn: tổng quan trực quan và ghi nhanh nước uống theo ngày của máy chủ
function Dashboard({ plan, profileId, onPlanChange }: {
  plan: Plan; profileId: string; onPlanChange: (plan: Plan | null) => void;
}) {
  const { t, locale } = useFitCopy();
  const [today, setToday] = useState<TodayWorkout>();
  const [nutrition, setNutrition] = useState<DailyMeals>();
  const [water, setWater] = useState<components["schemas"]["WaterDay"]>();
  const [waterError, setWaterError] = useState("");
  const [workoutError, setWorkoutError] = useState("");
  const [targetError, setTargetError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [savingWater, setSavingWater] = useState(false);
  const [waterSaveError, setWaterSaveError] = useState("");
  const [waterSaved, setWaterSaved] = useState(false);
  const pendingWater = useRef<{ id: string; day: string }>(undefined);
  const number = new Intl.NumberFormat(locale);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setWorkoutError("");
    void browserApi.GET("/workouts/today", { signal }).then(apiData).then(workout => {
      if (!signal.aborted) setToday(workout);
    }).catch((failure: unknown) => {
      if (!signal.aborted) setWorkoutError(errorText(failure, t.dashboard.workoutLoadError, t.offline));
    });
    return () => controller.abort();
  }, [attempt, plan.id, plan.revision, t]);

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
  }, [loadWater]);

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
  const day = today?.day ?? nutrition?.day ?? water?.day;
  return <div className="fit-dashboard">
    <section className="dashboard-hero" aria-labelledby="fit-dashboard-title">
      <h1 id="fit-dashboard-title" tabIndex={-1}>{t.dashboard.today}</h1>
      {day && <p className="dashboard-date">{formatPlanDate(day, locale)}</p>}
      <NutritionSummary title={t.dashboard.todayNutrition} meals={nutrition} loading={!nutrition && !targetError}>
        {targetError && <div className="flow">
          <Notice status="alert">{targetError}</Notice>
          <button className="secondary" onClick={() => setAttempt(current => current + 1)}>{t.retry}</button>
        </div>}
      </NutritionSummary>
    </section>

    <div className="dashboard-columns">
      <section className="dashboard-today" aria-labelledby="fit-today-title">
        <div className="dashboard-today-content">
          <p className="dashboard-kicker">{t.dashboard.nextAction}</p>
          <h2 id="fit-today-title">{today?.exercise?.name_vi ?? t.dashboard.training}</h2>
          {activity && <p>{activity.hint}</p>}
          {today?.status === "ready" && today.exercise_count !== undefined &&
            <p className="dashboard-workout-count">{t.dashboard.exerciseCount.replace("{count}", number.format(today.exercise_count))}</p>}
          {today?.status === "complete" && today.completed_sets !== undefined &&
            <p className="dashboard-workout-count">{t.workout.totalSets} · {number.format(today.completed_sets)}</p>}
          {activity?.destination === "week"
            ? <a className="button dashboard-link" href="#fit-week">{activity.label}<span aria-hidden="true">↓</span></a>
            : activity && <Link className="button dashboard-link" href="/app/workout">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4v16l13-8z" /></svg>
              {activity.label}
            </Link>}
          {workoutError && <>
            <Notice status="alert">{workoutError}</Notice>
            <button className="button" onClick={() => setAttempt(current => current + 1)}>{t.retry}</button>
          </>}
          {!activity && !workoutError && <p role="status">{t.loading}</p>}
        </div>
        <WorkoutPhotos />
      </section>

      <WeekProgress plan={plan} profileId={profileId} today={day} />

      <section className="panel dashboard-water" aria-labelledby="fit-water-title">
        <div className="dashboard-water-heading">
          <span className="dashboard-chip" data-tone="water" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z" />
            </svg>
          </span>
          <div>
            <h3 id="fit-water-title">{t.dashboard.water}</h3>
            {water && <p className="dashboard-water-total">
              <strong>{number.format(water.total_ml)}</strong> / {number.format(water.goal_ml)} {t.dashboard.milliliter}
            </p>}
          </div>
          {water && <button type="button" className="secondary dashboard-water-add" disabled={savingWater} aria-busy={savingWater}
            onClick={logGlass} aria-label={waterSaveError ? undefined : t.dashboard.waterQuickAdd.replace("{amount}", number.format(water.glass_ml))}>
            {waterSaveError ? t.retry : `+ ${number.format(water.glass_ml)} ${t.dashboard.milliliter}`}
          </button>}
        </div>
        {water && <span className="dashboard-glass-row" aria-hidden="true">
          {water.glasses_ml.map((ml, index) => <span key={index}
            style={{ "--glass-fill": ml / water.glass_ml } as CSSProperties} />)}
        </span>}
        {!water && !waterError && <p className="muted" role="status">{t.loading}</p>}
        {waterError && <>
          <Notice status="alert">{waterError}</Notice>
          <button className="secondary" onClick={() => loadWater()}>{t.retry}</button>
        </>}
        {waterSaveError && <Notice status="alert">{waterSaveError}</Notice>}
        {waterSaved && <p className="sr-only" role="status">{t.dashboard.waterSaved}</p>}
        <div className="dashboard-water-footer">
          {water && <p className="dashboard-water-status" role="status">
            {t.dashboard.waterTrackingGoal} · {water.remaining_ml === 0
              ? t.dashboard.waterGoalReached
              : t.dashboard.waterRemaining.replace("{amount}", number.format(water.remaining_ml))}
          </p>}
          <Link className="dashboard-water-history" href="/app/journal#water-entry">{t.dashboard.waterHistory}</Link>
        </div>
      </section>

      <WeekPlan plan={plan} profileId={profileId} today={day} onChange={onPlanChange} />
    </div>
  </div>;
}

// nnkienn: số buổi đã tập theo ngày lấy từ báo cáo tuần, ngày có lịch lấy từ lộ trình
function WeekProgress({ plan, profileId, today }: { plan: Plan; profileId: string; today?: string }) {
  const { t, locale } = useFitCopy();
  const [report, setReport] = useState<components["schemas"]["ActivityReport"]>();
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
  const planned = new Set(plan.sessions.map(session => session.day));

  useEffect(() => {
    if (!today) return;
    const controller = new AbortController();
    void browserApi.GET("/profiles/{profile_id}/reports", {
      params: { path: { profile_id: profileId }, query: { period: "week", day: today } }, signal: controller.signal,
    }).then(apiData).then(result => {
      if (!controller.signal.aborted) setReport(result);
    }).catch(() => undefined);
    return () => controller.abort();
  }, [profileId, today, plan.revision]);

  if (!report) return null;
  // nnkienn: báo cáo chỉ trả ngày đã qua, khung tuần lấy từ start_day của backend để vẫn hiện đủ bảy ngày
  const done = new Set(report.days.filter(entry => entry.completed_workouts > 0).map(entry => entry.day));
  return <section className="panel dashboard-progress" aria-labelledby="fit-progress-title">
    <div className="dashboard-progress-heading">
      <Image src={fitMascot} alt="" sizes="44px" />
      <h2 id="fit-progress-title">{t.dashboard.weekProgress
        .replace("{done}", String(report.current.totals.completed_workouts))
        .replace("{planned}", String(plan.sessions.length))}</h2>
    </div>
    <ol className="dashboard-days" aria-label={t.dashboard.weekDays}>
      {Array.from({ length: 7 }, (_, offset) => shiftCalendarDay(report.current.start_day, offset)).map(day => {
        const state = done.has(day) ? "done" : planned.has(day) ? "planned" : "rest";
        const label = state === "done" ? t.dashboard.weekDone : state === "planned" ? t.dashboard.weekPlanned : t.dashboard.weekRest;
        return <li key={day} data-state={state} aria-current={day === today ? "date" : undefined}
          aria-label={`${formatPlanDate(day, locale)}: ${label}`}>
          <span aria-hidden="true">{state === "done" ? "✓" : ""}</span>
          <small aria-hidden="true">{weekday.format(new Date(day + "T00:00:00Z"))}</small>
        </li>;
      })}
    </ol>
  </section>;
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
      {stage === "ready" && <section className="fit-setting-group" aria-labelledby="fit-settings-progress">
        <h2 id="fit-settings-progress">{t.settings.progress}</h2>
        <div className="fit-setting-list">
          <Link className="fit-setting-row" href="/app/reports">
            <span><strong>{t.journal.reports}</strong><small>{t.journal.reportsHint}</small></span><span aria-hidden="true">›</span>
          </Link>
        </div>
      </section>}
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
          <AppearanceSettings />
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
      <Dashboard key={`${profile.id}:${plan.id}`} plan={plan} profileId={profile.id}
        onPlanChange={updated => setSnapshot(current => current?.profile.id === profile.id
          ? { ...current, plan: updated } : current)} />
    </div>;
  }

  return <Shell simple={simple} appChrome brand={!settings && !edit && Boolean(plan)} navigation={profile && !edit && (settings || plan) ? (settings ? "settings" : "today") : undefined} actions={profile && (
    edit ? <button className="secondary" disabled={busy} onClick={() => {
      setError(""); setEdit(undefined);
    }}>{settings ? easy.settings : t.setup.cancelEdit}</button>
      : simple && simpleAccount ? <button className="secondary" type="button" onClick={() => setSimpleAccount(false)}>{easy.back}</button>
        : simple || (!settings && !plan) ? <Link className="secondary" href={settings ? "/app" : "/account"}>
          {settings ? easy.back : easy.settings}
        </Link> : undefined
  )}><div ref={content}>{body}</div></Shell>;
}
