"use client";

import { useEffect, type ReactNode } from "react";
import { planReviewDetails } from "@nyxara-fit/shared";
import { Loading, Notice, Shell } from "@/components/layout/shell";
import { Link, useRouter } from "@/i18n/navigation";
import { useFitPage } from "@/modules/today/hooks/use-fit-page";
import { ScreeningForm } from "./health-forms";
import { PlanBuildStatus } from "./plan-build-status";

// nnkienn: hỏi sàng lọc khi vào Tập luyện, dùng thẳng workout_gate và has_active_plan từ backend
export function TrainingSetup({ children }: { children: ReactNode }) {
  const {
    profile, status, simple, t, easy, busy, error, load, edit, setEdit, content,
    snapshot, creating, plan, planReady, setPlanReady, generate,
  } = useFitPage({});
  const router = useRouter();
  const gate = status?.workout_gate;
  const blockedOnProfile = gate === "verify_email" || gate === "consent" || gate === "profile";
  useEffect(() => {
    if (blockedOnProfile) router.replace("/app");
  }, [blockedOnProfile, router]);

  let body;
  if (!profile || !status || blockedOnProfile) {
    body = error ? <><Notice status="alert">{error}</Notice>
      <button className="button" onClick={load}>{t.retry}</button></> : <Loading />;
  } else if (gate === "screening" || edit === "screening") {
    body = <>
      {error && <Notice status="alert">{error}</Notice>}
      <ScreeningForm id={profile.id} questions={status.options?.screening_questions}
        onSaved={load} confirmChange={simple && gate !== "screening"} />
    </>;
  } else if (gate === "stopped") {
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
  } else if (creating || (planReady && plan)) {
    body = <PlanBuildStatus onOpen={plan ? () => setPlanReady(false) : undefined} />;
  } else if (gate === "needs_plan" || (!status.has_active_plan && !plan)) {
    body = <section className="panel setup-card setup-wizard plan-review flow">
      <header className="setup-heading"><h1 tabIndex={-1}>{t.setup.ready}</h1></header>
      {status.health && <dl className="plan-preview">
        {planReviewDetails(t, status.health).map(({ label, value }) =>
          <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>}
      {status.screening && <Notice>{status.screening.advice}</Notice>}
      {error && <Notice status="alert">{error}</Notice>}
      <div className="plan-review-actions">
        <button className="button" disabled={busy} onClick={generate}>{simple ? easy.makePlan : t.plan.create}</button>
        {!simple && <Link className="secondary" href="/account?edit=profile">{t.profileForm.edit}</Link>}
      </div>
    </section>;
  } else {
    return children;
  }

  return <Shell appChrome simple={simple} navigation="workout"
    actions={simple && <Link className="text-button" href="/app">{easy.back}</Link>}>
    <div ref={content}>{body}</div>
  </Shell>;
}
