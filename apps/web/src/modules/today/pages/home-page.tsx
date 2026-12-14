"use client";

import { Link } from "@/i18n/navigation";
import { ConfirmDialog } from "@/components/layout/confirm-dialog";
import { AuthPanel } from "@/modules/auth/components/auth-panel";
import { CoachIntro } from "@/modules/health/components/coach-chat";
import { ConsentForm,ProfileForm,ScreeningForm,profileWizardKey } from "@/modules/health/components/health-forms";
import { Loading,Notice,Shell } from "@/components/layout/shell";
import "@/modules/journal/nutrition.css";

import { useFitPage } from "../hooks/use-fit-page";
import { Dashboard } from "../components/dashboard";
import { PlanSetup } from "../components/plan-setup";
import { SimpleHome } from "../components/simple-home";
import { SettingsOverview } from "@/modules/settings/components/settings-overview";
import { StartingGoal } from "@/modules/onboarding/components/starting-goal";

const setupStep = { consent: 0, profile: 1 } as const;


// nnkienn: ghép các bước thiết lập và tổng quan Hôm nay
export default function FitPage({ settings = false }: { settings?: boolean }) {
  const model = useFitPage({ settings, today: !settings });
  const {
    profile, status, easy, t, error, load, edit, stage, verify, locale, setVerify, profileSaved, simple, setEdit,
    busy, setProfileEdit, setError,
    dataPage, setDataPage, content, modeDialog, changeMode, saveStartingGoal,
  } = model;
  const choosingGoal = !settings && !edit && status?.choose_starting_goal;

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
  } else if (choosingGoal) {
    body = <StartingGoal simple={simple} editing={false} busy={busy} error={error} onSave={saveStartingGoal} />;
  } else if (simple) {
    body = <SimpleHome key={profile.id} profileId={profile.id} health={status} />;
  } else {
    body = <Dashboard key={profile.id} profileId={profile.id} goal={status.health?.sessions_per_week}
      caution={status.screening && status.screening.result !== "ok" ? status.screening.advice : undefined} error={error} />;
  }

  return <Shell simple={simple} appChrome screen={!settings && !simple && !edit && !choosingGoal && stage === "ready" ? "today" : undefined} navigation={profile && !edit && !choosingGoal && (settings || stage === "ready") ? (settings ? "settings" : "today") : undefined} actions={profile && (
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
        : (settings && simple) || (!settings && stage !== "ready") ? <Link className={simple ? "text-button" : "secondary"} href={settings ? "/app" : "/account"}>
          {settings ? easy.back : easy.settings}
        </Link> : undefined
  )}>
    <div ref={content}>{body}</div>
    {settings && <ConfirmDialog dialog={modeDialog} title={t.entry.changeMode}
      description={simple ? t.entry.confirmStandardMode : t.entry.confirmSimpleMode}
      confirm={t.entry.changeMode} onConfirm={changeMode} />}
  </Shell>;
}
