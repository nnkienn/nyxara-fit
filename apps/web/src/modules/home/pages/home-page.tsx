"use client";

import { useFitCopy } from "@/i18n/copy";
import { localizedPaths } from "@/app/localized-paths";
import Image from "next/image";
import { Link, useRouter } from "@/i18n/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { apiData, FitApiError, formatPlanDate, planReviewDetails, todayAction, waterProgressData, type components } from "@nyxara-fit/shared";
import { appRegistrationKey } from "@/modules/auth/hooks/use-auth-panel";
import { ConfirmDialog } from "@/components/layout/confirm-dialog";
import { AuthPanel } from "@/modules/auth/components/auth-panel";
import { browserApi, errorText } from "@/client/api";
import { CoachIntro } from "@/modules/health/components/coach-chat";
import { ConsentForm, ProfileForm, ScreeningForm, profileWizardKey } from "@/modules/health/components/health-forms";
import { PlanBuildStatus } from "@/modules/health/components/plan-build-status";
import { WeekPlan } from "@/modules/workout/components/week-plan";
import { WorkoutWeekDots } from "@/modules/workout/components/workout-week-dots";
import { Loading, NavIcon, Notice, Shell } from "@/components/layout/shell";
import { LanguageSwitch } from "@/components/layout/language-switch";
import { SettingsLayout, SignOutButton } from "@/modules/account/components/settings-layout";
import { AIPreferences } from "@/modules/account/components/ai-preferences";
import { WorkoutReminders } from "@/modules/account/components/workout-reminders";
import { AppearanceSettings } from "@/modules/account/components/appearance-settings";
import fitMascot from "../../../../../../packages/shared/assets/fit-mascot.png";
import { useActivityReport, weekProgressText } from "@/modules/journal/use-activity-report";
import { useTodayWorkout } from "@/modules/workout/use-today-workout";
import { NutritionSummary } from "@/modules/journal/components/nutrition-summary";
import { WeightJournal } from "@/modules/journal/components/weight-journal";
import "@/modules/journal/nutrition.css";

type HealthStatus = components["schemas"]["HealthStatus"];
type Plan = components["schemas"]["Plan"];
type DailyMeals = components["schemas"]["DailyMeals"];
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
              <span className="setup-step-marker" aria-hidden="true">{done ? <NavIcon name="check" /> : index + 1}</span><span>{label}</span>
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

// nnkienn: tổng quan trực quan và ghi nhanh nước uống theo ngày của máy chủ
function Dashboard({ plan, profileId, goal, caution, error, onPlanChange }: {
  plan: Plan; profileId: string; goal?: number; caution?: string; error?: string; onPlanChange: (plan: Plan | null) => void;
}) {
  const { t, locale } = useFitCopy();
  const [nutrition, setNutrition] = useState<DailyMeals>();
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
  const weekChip = weekProgressText(t.dashboard.weekProgress, locale, report, goal);
  const completed = report?.current.totals.completed_workouts;
  const weekTotal = weekProgressText(t.dashboard.weekTotal, locale, report, goal);
  return <div className="fit-dashboard">
    <div className="dashboard-band">
      <header className="dashboard-heading">
        <div>
          {day && <p className="dashboard-date">{formatPlanDate(day, locale)}</p>}
          <h1 id="fit-dashboard-title" tabIndex={-1}>{t.dashboard.today}</h1>
          {weekChip && <p className="fit-tag dashboard-week-chip"><NavIcon name="flame" />{weekChip}</p>}
        </div>
        <Image src={fitMascot} alt="" sizes="72px" priority />
      </header>
      {caution && <Notice>{caution}</Notice>}
      {error && <Notice status="alert">{error}</Notice>}
      <section className="panel dashboard-today flow" aria-labelledby="fit-today-title">
        {preview && <div className="dashboard-session-tags">
          <span className="fit-tag">{t.workout.sessionPosition.replace("{number}", number.format(preview.session_number))
            .replace("{total}", number.format(preview.session_count))}</span>
          <span className="fit-tag" data-tone="water">{t.profileForm.settings[preview.setting]}</span>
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

// nnkienn: một việc hôm nay, một lối ghi bữa và một dòng tiến độ đọc được
function SimpleHome({ profileId, health, plan }: { profileId: string; health: HealthStatus; plan: Plan }) {
  const { t, easy, locale } = useFitCopy();
  const [attempt, setAttempt] = useState(0);
  const { today, error } = useTodayWorkout(attempt, plan.revision);
  const { report, error: weekError } = useActivityReport(profileId, "week", undefined, plan.revision);
  const activity = today && todayAction(t, today.status);
  const progress = weekProgressText(easy.weekTotal, locale, report, health.health?.sessions_per_week);
  return <div className="simple-home">
    <section className="flow simple-home-card">
      <Image src={fitMascot} alt="" sizes="92px" priority />
      <h1 tabIndex={-1}>{easy.home}</h1>
      {health.screening?.result === "caution" && <Notice>{health.screening.advice}</Notice>}
      {activity ? <><p>{activity.hint}</p>
        <Link className="button" href={activity.destination === "week" ? "/app/reports" : "/app/workout"}>{activity.label}</Link>
      </> : error ? <><Notice status="alert">{error}</Notice>
        <button className="button" onClick={() => setAttempt(current => current + 1)}>{t.retry}</button>
      </> : <Loading />}
      <Link className="secondary" href="/app/journal">{t.journal.logMeal}</Link>
    </section>
    <section className="simple-home-week">
      <h2>{easy.weekTitle}</h2>
      {progress ? <p className="fit-number">{progress}</p>
        : weekError ? <Notice status="alert">{weekError}</Notice>
        : report ? <p>{easy.weekUnavailable}</p> : <Loading lines={1} />}
    </section>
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
  const modeDialog = useRef<HTMLDialogElement>(null);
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
  const screen = `${settings}:${simple}:${simpleAccount}:${edit ?? stage}:${verify}:${creating}:${planReady}:${Boolean(plan)}`;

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
      const editingProfile = (health.stage === "ready" || health.stage === "stopped") &&
        new URLSearchParams(window.location.search).get("edit") === "profile";
      setEdit(editingProfile ? "profile" : undefined);
      setVerify(health.stage === "verify_email" && !!sessionStorage.getItem(appRegistrationKey));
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

  // nnkienn: giữ lối vào biểu mẫu chỉnh hồ sơ khi tải lại, xóa khi lưu hoặc hủy
  function setProfileEdit(open: boolean) {
    const url = new URL(window.location.href);
    if (open) url.searchParams.set("edit", "profile");
    else url.searchParams.delete("edit");
    window.history.replaceState(null, "", url);
    setEdit(open ? "profile" : undefined);
  }

  // nnkienn: về màn trước chỉ sau khi biểu mẫu đã lưu thành công
  async function profileSaved() {
    if (edit === "profile") setProfileEdit(false);
    await load();
  }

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
    if (!profile || busy) return;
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
        : <Loading />}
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
        <button className="button" disabled={busy} aria-haspopup="dialog" onClick={() => modeDialog.current?.showModal()}>{t.entry.changeMode}</button>
        <button className="secondary" type="button" onClick={() => setSimpleAccount(true)}>{t.settings.account}</button>
      </>}
    </section> : <SettingsLayout section="overview" title={easy.settings} description={t.settings.description} family={family}>
      {error && <Notice status="alert">{error}</Notice>}
      {stage === "ready" && <section className="fit-setting-group" aria-labelledby="fit-settings-progress">
        <h2 id="fit-settings-progress">{t.settings.progress}</h2>
        <div className="fit-setting-list">
          <Link className="fit-setting-row" href="/app/reports">
            <span><strong>{t.journal.reports}</strong><small>{t.journal.reportsHint}</small></span><NavIcon name="forward" />
          </Link>
        </div>
      </section>}
      {(stage === "ready" || stage === "stopped") && <section className="fit-setting-group" aria-labelledby="fit-settings-health">
        <h2 id="fit-settings-health">{t.profile}</h2>
        <div className="fit-setting-list">
          <button className="fit-setting-row" type="button" onClick={() => setProfileEdit(true)}>
            <span><strong>{t.profileForm.edit}</strong><small>{t.settings.profileHint}</small></span><NavIcon name="forward" />
          </button>
          <button className="fit-setting-row" type="button" onClick={() => setEdit("screening")}>
            <span><strong>{t.settings.screening}</strong><small>{t.settings.screeningHint}</small></span><NavIcon name="forward" />
          </button>
        </div>
      </section>}
      <section className="fit-setting-group" aria-labelledby="fit-settings-display">
        <h2 id="fit-settings-display">{t.settings.preferences}</h2>
        <div className="fit-setting-list">
          <div className="fit-setting-row">
            <span><strong>{t.settings.appearance}</strong><small>{t.entry.standard}</small>
              {status.recommended_ui_mode === "simple" && <small>{t.entry.recommendedSimple}</small>}</span>
            <button className="secondary" type="button" disabled={busy} aria-haspopup="dialog" onClick={() => modeDialog.current?.showModal()}>{t.entry.changeMode}</button>
          </div>
          <div className="fit-setting-row"><strong>{t.settings.language}</strong><LanguageSwitch full /></div>
          <AppearanceSettings />
        </div>
      </section>
      <section className="fit-setting-group" aria-labelledby="fit-settings-account">
        <h2 id="fit-settings-account">{t.settings.account}</h2>
        <div className="fit-setting-list">
          <Link className="fit-setting-row" href="/account/security">
            <span><strong>{t.security.title}</strong><small>{t.settings.securityHint}</small></span><NavIcon name="forward" />
          </Link>
          {family && <Link className="fit-setting-row" href="/account/family">
            <span><strong>{t.security.family}</strong><small>{t.settings.familyHint}</small></span><NavIcon name="forward" />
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
          <a className="fit-setting-row" href={localizedPaths.guide[locale]}><strong>{t.entry.guide}</strong><NavIcon name="forward" /></a>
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
        ? <ProfileForm id={profile.id} previous={status.health} onSaved={profileSaved} simple={simple} />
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
        {!simple && <button className="secondary" disabled={busy} onClick={() => setProfileEdit(true)}>{t.profileForm.edit}</button>}
      </div>
    </section>;
  } else if (simple) {
    body = <SimpleHome profileId={profile.id} health={status} plan={plan} />;
  } else {
    body = <Dashboard key={`${profile.id}:${plan.id}`} plan={plan} profileId={profile.id} goal={status.health?.sessions_per_week}
      caution={status.screening?.result === "caution" ? status.screening.advice : undefined} error={error}
      onPlanChange={updated => setSnapshot(current => current?.profile.id === profile.id
        ? { ...current, plan: updated } : current)} />;
  }

  return <Shell simple={simple} appChrome screen={!settings && !simple && !edit && plan && stage === "ready" ? "today" : undefined} navigation={profile && !edit && (settings || plan) ? (settings ? "settings" : "today") : undefined} actions={profile && (
    edit ? <button className="secondary" disabled={busy} onClick={() => {
      if (edit === "profile") {
        sessionStorage.removeItem(profileWizardKey(profile.id, simple, !!status?.health));
        setProfileEdit(false);
      } else {
        setEdit(undefined);
      }
      setError("");
    }}>{simple ? easy.back : settings ? easy.settings : t.setup.cancelEdit}</button>
      : simple && simpleAccount ? <button className="secondary" type="button" onClick={() => setSimpleAccount(false)}>{easy.back}</button>
        : simple || (!settings && !plan) ? <Link className={simple ? "text-button" : "secondary"} href={settings ? "/app" : "/account"}>
          {settings ? easy.back : easy.settings}
        </Link> : undefined
  )}>
    <div ref={content}>{body}</div>
    {settings && <ConfirmDialog dialog={modeDialog} title={t.entry.changeMode}
      description={simple ? t.entry.confirmStandardMode : t.entry.confirmSimpleMode}
      confirm={t.entry.changeMode} onConfirm={changeMode} />}
  </Shell>;
}
