"use client";

import { Link } from "@/i18n/navigation";
import { AuthPanel } from "@/modules/auth/components/auth-panel";
import { CoachIntro } from "@/modules/health/components/coach-chat";
import { ConsentForm,ProfileForm } from "@/modules/health/components/health-forms";
import { Loading,Notice,Shell } from "@/components/layout/shell";
import "@/modules/journal/nutrition.css";

import { useFitPage } from "../hooks/use-fit-page";
import { Dashboard } from "../components/dashboard";
import { PlanSetup } from "../components/plan-setup";
import { SimpleHome } from "../components/simple-home";
import { StartingGoal } from "@/modules/onboarding/components/starting-goal";

const setupStep = { consent: 0, profile: 1 } as const;


// nnkienn: ghép các bước thiết lập và tổng quan Hôm nay
export default function FitPage() {
  const {
    profile, status, easy, t, error, load, stage, verify, locale, setVerify, simple,
    busy, content, saveStartingGoal,
  } = useFitPage({ today: true });
  const choosingGoal = status?.choose_starting_goal;

  let body;
  if (!profile || !status) {
    body = <section className="panel setup-card flow">
      <h1 tabIndex={-1}>{t.home}</h1>
      {error ? <><Notice status="alert">{error}</Notice><button className="button" onClick={load}>{t.retry}</button></>
        : <Loading />}
    </section>;
  } else if (stage === "verify_email") {
    body = verify ? <AuthPanel locale={locale} signedIn={load} initialMode="register" />
      : <section className="panel setup-card flow">
        <CoachIntro title={t.verify} hint={t.coach.checkEmail} /><p>{t.verificationRequired}</p>
        <button className="button" onClick={() => setVerify(true)}>{t.sendVerification}</button>
      </section>;
  } else if (stage === "consent" || stage === "profile") {
    const form = <>{error && <Notice status="alert">{error}</Notice>}
      {stage === "profile"
        ? <ProfileForm id={profile.id} previous={status.health} onSaved={load} simple={simple} />
        : <ConsentForm id={profile.id} version={status.consent_version} onSaved={load} />}
    </>;
    body = !simple
      ? <PlanSetup step={setupStep[stage]}>{form}</PlanSetup> : form;
  } else if (choosingGoal) {
    body = <StartingGoal simple={simple} editing={false} busy={busy} error={error} onSave={saveStartingGoal} />;
  } else if (simple) {
    body = <SimpleHome key={profile.id} profileId={profile.id} health={status} />;
  } else {
    body = <Dashboard key={profile.id} profileId={profile.id} goal={status.health?.sessions_per_week}
      caution={status.screening && status.screening.result !== "ok" ? status.screening.advice : undefined} error={error} />;
  }

  return <Shell simple={simple} appChrome screen={!simple && !choosingGoal && stage === "ready" ? "today" : undefined}
    navigation={profile && !choosingGoal && stage === "ready" ? "today" : undefined}
    actions={profile && stage !== "ready" && <Link className={simple ? "text-button" : "secondary"} href="/account">{easy.settings}</Link>}>
    <div ref={content}>{body}</div>
  </Shell>;
}
