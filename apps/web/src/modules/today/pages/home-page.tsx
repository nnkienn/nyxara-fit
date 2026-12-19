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


// nnkienn: ghép các bước thiết lập và tổng quan Hôm nay theo active_gate backend quyết định
export default function FitPage() {
  const {
    profile, status, easy, t, error, load, verify, locale, setVerify, simple,
    busy, content, saveStartingGoal,
  } = useFitPage({ today: true });
  const gate = status?.active_gate;

  let body;
  if (!profile || !status) {
    body = <section className="panel setup-card flow">
      <h1 tabIndex={-1}>{t.home}</h1>
      {error ? <><Notice status="alert">{error}</Notice><button className="button" onClick={load}>{t.retry}</button></>
        : <Loading />}
    </section>;
  } else if (gate === "verify_email") {
    body = verify ? <AuthPanel locale={locale} signedIn={load} initialMode="register" />
      : <section className="panel setup-card flow">
        <CoachIntro title={t.verify} hint={t.coach.checkEmail} /><p>{t.verificationRequired}</p>
        <button className="button" onClick={() => setVerify(true)}>{t.sendVerification}</button>
      </section>;
  } else if (gate === "consent" || gate === "profile") {
    const form = <>{error && <Notice status="alert">{error}</Notice>}
      {gate === "profile"
        ? <ProfileForm id={profile.id} previous={status.health} options={status.options} today={profile.today} onSaved={load} simple={simple} />
        : <ConsentForm id={profile.id} version={status.consent_version} controller={status.data_controller} simple={simple} onSaved={load} />}
    </>;
    body = !simple
      ? <PlanSetup step={setupStep[gate]}>{form}</PlanSetup> : form;
  } else if (gate === "starting_goal") {
    body = <StartingGoal simple={simple} editing={false} busy={busy} error={error} onSave={saveStartingGoal} />;
  } else if (gate !== "ready") {
    body = <section className="panel setup-card flow">
      <h1 tabIndex={-1}>{t.home}</h1>
      <Notice status="alert">{error || t.error}</Notice>
      <button className="button" onClick={load}>{t.retry}</button>
    </section>;
  } else if (simple) {
    body = <SimpleHome key={profile.id} profileId={profile.id} health={status} />;
  } else {
    body = <Dashboard key={profile.id} profileId={profile.id}
      caution={status.caution_advice ?? undefined} error={error} />;
  }

  return <Shell simple={simple} appChrome screen={!simple && gate === "ready" ? "today" : undefined}
    navigation={profile && gate === "ready" ? "today" : undefined}
    actions={profile && gate !== "ready" && gate !== "starting_goal" && <Link className={simple ? "text-button" : "secondary"} href="/account">{easy.settings}</Link>}>
    <div ref={content}>{body}</div>
  </Shell>;
}
