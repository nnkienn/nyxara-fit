"use client";

import { Link } from "@/i18n/navigation";
import { planReviewDetails } from "@nyxara-fit/shared";
import { ConfirmDialog } from "@/components/layout/confirm-dialog";
import { AuthPanel } from "@/modules/auth/components/auth-panel";
import { CoachIntro } from "@/modules/health/components/coach-chat";
import { ConsentForm,ProfileForm,ScreeningForm,profileWizardKey } from "@/modules/health/components/health-forms";
import { PlanBuildStatus } from "@/modules/health/components/plan-build-status";
import { Loading,Notice,Shell } from "@/components/layout/shell";
import "@/modules/journal/nutrition.css";

import { useFitPage } from "../hooks/use-fit-page";
import { Dashboard } from "../components/dashboard";
import { PlanSetup } from "../components/plan-setup";
import { SimpleHome } from "../components/simple-home";
import { SettingsOverview } from "@/modules/settings/components/settings-overview";

const setupStep = { consent: 0, profile: 1 } as const;


// nnkienn: ghép các bước thiết lập và tổng quan Hôm nay
export default function FitPage({ settings = false }: { settings?: boolean }) {
  const model = useFitPage({ settings });
  const {
    profile, status, easy, t, error, load, edit, stage, verify, locale, setVerify, profileSaved, simple, setEdit,
    snapshot, busy, creating, plan, planReady, setPlanReady, generate, setProfileEdit, setError,
    dataPage, setDataPage, content, modeDialog, changeMode,
  } = model;

  let body;
  if (!profile || !status) {
    body = <section className="panel setup-card flow">
      <h1 tabIndex={-1}>{settings ? easy.settings : t.home}</h1>
      {error ? <><Notice status="alert">{error}</Notice><button className="button" onClick={load}>{t.retry}</button></>
        : <Loading />}
    </section>;
  } else if (settings && !edit) {

    body = <SettingsOverview model={{ ...model, profile, status }} />;

  } else if (stage === "verify_email") {
    body = verify ? <AuthPanel locale={locale} signedIn={load} initialMode="register" />
      : <section className="panel setup-card flow">
        <CoachIntro title={t.verify} hint={t.coach.checkEmail} /><p>{t.verificationRequired}</p>
        <button className="button" onClick={() => setVerify(true)}>{t.sendVerification}</button>
      </section>;
  } else if (edit || stage === "consent" || stage === "profile") {
    const form = <>{error && <Notice status="alert">{error}</Notice>}
      {edit === "profile" || stage === "profile"
        ? <ProfileForm id={profile.id} previous={status.health} onSaved={profileSaved} simple={simple} />
        : edit === "screening"
          ? <ScreeningForm id={profile.id} onSaved={load} />
          : <ConsentForm id={profile.id} version={status.consent_version} onSaved={load} />}
    </>;
    body = !simple && !edit && (stage === "consent" || stage === "profile")
      ? <PlanSetup step={setupStep[stage]}>{form}</PlanSetup> : form;
  } else if (!plan && status.plan_status === "stopped") {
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
        {/* nnkienn: chưa sàng lọc thì nút tạo lộ trình mở màn sàng lọc trước */}
        <button className="button" disabled={busy}
          onClick={status.plan_status === "needs_screening" ? () => setEdit("screening") : generate}>
          {simple ? easy.makePlan : t.plan.create}
        </button>
        {!simple && <button className="secondary" disabled={busy} onClick={() => setProfileEdit(true)}>{t.profileForm.edit}</button>}
      </div>
    </section>;
  } else if (simple) {
    body = <SimpleHome profileId={profile.id} health={status} plan={plan} />;
  } else {
    body = <Dashboard key={`${profile.id}:${plan.id}`} plan={plan} profileId={profile.id} goal={status.health?.sessions_per_week}
      caution={status.screening?.result === "caution" ? status.screening.advice : undefined} error={error} />;
  }

  return <Shell simple={simple} appChrome screen={!settings && !simple && !edit && plan && stage === "ready" ? "today" : undefined} navigation={profile && !edit && (settings || plan || stage === "ready") ? (settings ? "settings" : "today") : undefined} actions={profile && (
    edit ? <button className="secondary" disabled={busy} onClick={() => {
      if (edit === "profile") {
        sessionStorage.removeItem(profileWizardKey(profile.id, simple, !!status?.health));
        setProfileEdit(false);
      } else {
        setEdit(undefined);
      }
      setError("");
    }}>{simple ? easy.back : settings ? easy.settings : t.setup.cancelEdit}</button>
      : dataPage ? <button className="secondary" type="button" onClick={() => setDataPage(dataPage === "withdraw" ? "data" : undefined)}>{easy.back}</button>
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
