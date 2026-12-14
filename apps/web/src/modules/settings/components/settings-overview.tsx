"use client";

import { useState } from "react";
import { BillingPlan } from "./billing-plan";
import { MyData } from "./my-data";
import { localizedPaths } from "@/app/localized-paths";
import { Link } from "@/i18n/navigation";
import { NavIcon,Notice } from "@/components/layout/shell";
import { LanguageSwitch } from "@/components/layout/language-switch";
import { SettingsLayout,SignOutButton } from "@/modules/account/components/settings-layout";
import { AIPreferences } from "@/modules/account/components/ai-preferences";
import { WorkoutReminders } from "@/modules/account/components/workout-reminders";
import { AppearanceControl } from "@/components/layout/appearance-control";
import "@/modules/journal/nutrition.css";

import type { useFitPage } from "@/modules/today/hooks/use-fit-page";
import { RescuePreference } from "./rescue-preference";
import { UserMemorySettings } from "./user-memory";
import { StartingGoal } from "@/modules/onboarding/components/starting-goal";

// nnkienn: hiển thị tổng quan cài đặt theo chế độ
export function SettingsOverview({ model }: { model: ReturnType<typeof useFitPage> & { status: NonNullable<ReturnType<typeof useFitPage>["status"]>; profile: NonNullable<ReturnType<typeof useFitPage>["profile"]> } }) {
  const {
    simple, dataPage, t, easy, error, busy, modeDialog, setDataPage, family, stage, setProfileEdit,
    setEdit, status, familyError, setFamilyAttempt, profile, locale, saveStartingGoal,
  } = model;
  const [choice, setChoice] = useState("");
  const [billing, setBilling] = useState(false);
  const canChangeGoal = stage === "ready" && !status.choose_starting_goal;
  if (simple && billing) return <BillingPlan simple />;
  if (dataPage === "goal") return <StartingGoal key={profile.id} simple={simple} editing
    current={status.starting_goal} busy={busy} error={error} onSave={saveStartingGoal} />;
  if (dataPage === "memory") return <UserMemorySettings key={profile.id} simple={simple} />;
  if (dataPage) return <MyData key={dataPage} id={profile.id} simple={simple} withdraw={dataPage === "withdraw"}
    onWithdraw={() => setDataPage("withdraw")} />;
  return simple ? <section className="panel setup-card flow">
    <h1 tabIndex={-1}>{easy.settings}</h1>
    {error && <Notice status="alert">{error}</Notice>}
    <fieldset className="flow">
      <legend>{t.choose}</legend>
      {[
        ["billing", easy.billing.title], ["mode", t.entry.changeMode], ["data", t.myData.title],
        ...(stage === "ready" ? [["memory", easy.memory.title]] : []),
        ...(canChangeGoal ? [["goal", easy.startingGoal.title]] : []),
        ["privacy", t.legal.privacy.title], ["terms", t.legal.terms.title],
        ["security", t.security.title], ["logout", t.logout],
      ].map(([value, label]) => <label key={value} className="check">
        <input type="radio" name="setting" checked={choice === value} onChange={() => setChoice(value)} />{label}
      </label>)}
    </fieldset>
    {choice === "privacy" || choice === "terms"
      ? <a className="button" href={localizedPaths[choice][locale]}>{t.coach.continue}</a>
      : choice === "logout" ? <SignOutButton /> : choice === "security"
      ? <Link className="button" href="/account/security">{t.coach.continue}</Link>
      : <button className="button" disabled={busy || !choice}
          onClick={() => choice === "billing" ? setBilling(true) : choice === "data" || choice === "memory" || choice === "goal"
            ? setDataPage(choice) : modeDialog.current?.showModal()}>{t.coach.continue}</button>}
  </section> : <SettingsLayout section="overview" title={easy.settings} description={t.settings.description} family={family}>
    {error && <Notice status="alert">{error}</Notice>}
    <BillingPlan key={profile.id} />
    {stage === "ready" && <section className="fit-setting-group" aria-labelledby="fit-settings-health">
      <h2 id="fit-settings-health">{t.profile}</h2>
      <div className="fit-setting-list">
        <button className="fit-setting-row" type="button" onClick={() => setProfileEdit(true)}>
          <span><strong>{t.profileForm.edit}</strong><small>{t.settings.profileHint}</small></span><NavIcon name="forward" />
        </button>
        {status.plan_status !== "needs_screening" && <button className="fit-setting-row" type="button" onClick={() => setEdit("screening")}>
          <span><strong>{t.settings.screening}</strong><small>{t.settings.screeningHint}</small></span><NavIcon name="forward" />
        </button>}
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
        <AppearanceControl />
        {stage === "ready" && <>
          <RescuePreference />
          {canChangeGoal && <button className="fit-setting-row" type="button" onClick={() => setDataPage("goal")}>
            <span><strong>{t.startingGoal.title}</strong>
              <small>{status.starting_goal ? t.startingGoal[status.starting_goal] : t.startingGoal.unset}</small></span>
            <NavIcon name="forward" />
          </button>}
          <button className="fit-setting-row" type="button" onClick={() => setDataPage("memory")}>
            <strong>{t.memory.title}</strong><NavIcon name="forward" />
          </button>
        </>}
      </div>
    </section>
    <section className="fit-setting-group" aria-labelledby="fit-settings-account">
      <h2 id="fit-settings-account">{t.settings.account}</h2>
      <div className="fit-setting-list">
        <button className="fit-setting-row" type="button" onClick={() => setDataPage("data")}>
          <strong>{t.myData.title}</strong><NavIcon name="forward" />
        </button>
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
        <a className="fit-setting-row" href={localizedPaths.privacy[locale]}><strong>{t.legal.privacy.title}</strong><NavIcon name="forward" /></a>
        <a className="fit-setting-row" href={localizedPaths.terms[locale]}><strong>{t.legal.terms.title}</strong><NavIcon name="forward" /></a>
        <a className="fit-setting-row" href={localizedPaths.guide[locale]}><strong>{t.entry.guide}</strong><NavIcon name="forward" /></a>
      </div>
    </section>
  </SettingsLayout>;
}
