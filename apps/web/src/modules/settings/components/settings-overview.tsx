"use client";

import { useState } from "react";
import { BillingPlan } from "./billing-plan";
import type { settingsSections } from "../settings-section";
import { localizedPaths } from "@/app/localized-paths";
import { Link } from "@/i18n/navigation";
import { NavIcon,Notice } from "@/components/layout/shell";
import { LanguageSwitch } from "@/components/layout/language-switch";
import { SignOutButton } from "@/modules/account/components/settings-layout";
import { AIPreferences } from "@/modules/account/components/ai-preferences";
import { AppearanceControl } from "@/components/layout/appearance-control";
import "@/modules/journal/nutrition.css";

import type { useFitPage } from "@/modules/today/hooks/use-fit-page";
import { RescuePreference } from "./rescue-preference";

// nnkienn: hiển thị tổng quan cài đặt theo chế độ
export function SettingsOverview({ model, available }: {
  available: ReturnType<typeof settingsSections>;
  model: ReturnType<typeof useFitPage> & {
    status: NonNullable<ReturnType<typeof useFitPage>["status"]>;
    profile: NonNullable<ReturnType<typeof useFitPage>["profile"]>;
  };
}) {
  const {
    simple, t, easy, error, busy, modeDialog, family, stage,
    status, familyError, setFamilyAttempt, profile, locale,
  } = model;
  const [choice, setChoice] = useState("");
  return simple ? <section className="panel setup-card flow">
    <h1 tabIndex={-1}>{easy.settings}</h1>
    {error && <Notice status="alert">{error}</Notice>}
    <fieldset className="flow">
      <legend>{t.choose}</legend>
      {[
        ["billing", easy.billing.title], ["mode", t.entry.changeMode], ["data", t.myData.title],
        ...(available.notifications ? [["notifications", t.settings.reminders.title]] : []),
        ...(available.memory ? [["memory", easy.memory.title]] : []),
        ...(available.goal ? [["goal", easy.startingGoal.title]] : []),
        ["privacy", t.legal.privacy.title], ["terms", t.legal.terms.title],
        ["security", t.security.title], ["logout", t.logout],
      ].map(([value, label]) => <label key={value} className="check">
        <input type="radio" name="setting" checked={choice === value} onChange={() => setChoice(value)} />{label}
      </label>)}
    </fieldset>
    {choice === "privacy" || choice === "terms"
      ? <a className="button" href={localizedPaths[choice][locale]}>{t.coach.continue}</a>
      : choice === "logout" ? <SignOutButton />
      : !choice || choice === "mode"
      ? <button className="button" disabled={busy || !choice} onClick={() => modeDialog.current?.showModal()}>{t.coach.continue}</button>
      : <Link className="button" href={choice === "security" ? "/account/security" : `/account?edit=${choice}`}>{t.coach.continue}</Link>}
  </section> : <>
    {error && <Notice status="alert">{error}</Notice>}
    <BillingPlan key={profile.id} />
    {available.profile && <section className="fit-setting-group" aria-labelledby="fit-settings-health">
      <h2 id="fit-settings-health">{t.profile}</h2>
      <div className="fit-setting-list">
        <Link className="fit-setting-row" href="/account?edit=profile">
          <span className="fit-setting-lead">
            <span className="fit-setting-icon" aria-hidden="true"><NavIcon name="account" /></span>
            <span className="fit-setting-copy"><strong>{t.profileForm.edit}</strong><small>{t.settings.profileHint}</small></span>
          </span>
          <span className="fit-setting-chevron" aria-hidden="true"><NavIcon name="forward" /></span>
        </Link>
        {available.screening && <Link className="fit-setting-row" href="/account?edit=screening">
          <span className="fit-setting-lead">
            <span className="fit-setting-icon" data-tone="water" aria-hidden="true"><NavIcon name="heart" /></span>
            <span className="fit-setting-copy"><strong>{t.settings.screening}</strong><small>{t.settings.screeningHint}</small></span>
          </span>
          <span className="fit-setting-chevron" aria-hidden="true"><NavIcon name="forward" /></span>
        </Link>}
      </div>
    </section>}
    <section className="fit-setting-group" aria-labelledby="fit-settings-display">
      <h2 id="fit-settings-display">{t.settings.preferences}</h2>
      <div className="fit-setting-list">
        <div className="fit-setting-row">
          <span className="fit-setting-lead">
            <span className="fit-setting-icon" aria-hidden="true"><NavIcon name="system" /></span>
            <span className="fit-setting-copy">
              <strong>{t.settings.appearance}</strong>
              <small>{t.entry.standard}</small>
              {status.recommended_ui_mode === "simple" && <small>{t.entry.recommendedSimple}</small>}
            </span>
          </span>
          <button className="secondary" type="button" disabled={busy} aria-haspopup="dialog" onClick={() => modeDialog.current?.showModal()}>{t.entry.changeMode}</button>
        </div>
        <div className="fit-setting-row">
          <span className="fit-setting-lead">
            <span className="fit-setting-icon" data-tone="water" aria-hidden="true"><NavIcon name="globe" /></span>
            <span className="fit-setting-copy"><strong>{t.settings.language}</strong></span>
          </span>
          <LanguageSwitch full />
        </div>
        <AppearanceControl />
        {stage === "ready" && <RescuePreference />}
        {available.goal && <Link className="fit-setting-row" href="/account?edit=goal">
          <span className="fit-setting-lead">
            <span className="fit-setting-icon" aria-hidden="true"><NavIcon name="workout" /></span>
            <span className="fit-setting-copy">
              <strong>{t.startingGoal.title}</strong>
              <small>{status.starting_goal ? t.startingGoal[status.starting_goal] : t.startingGoal.unset}</small>
            </span>
          </span>
          <span className="fit-setting-chevron" aria-hidden="true"><NavIcon name="forward" /></span>
        </Link>}
        {available.notifications && <Link className="fit-setting-row" href="/account?edit=notifications">
          <span className="fit-setting-lead">
            <span className="fit-setting-icon" data-tone="water" aria-hidden="true"><NavIcon name="history" /></span>
            <span className="fit-setting-copy"><strong>{t.settings.reminders.title}</strong><small>{t.settings.reminders.workout}</small></span>
          </span>
          <span className="fit-setting-chevron" aria-hidden="true"><NavIcon name="forward" /></span>
        </Link>}
        {available.memory && <Link className="fit-setting-row" href="/account?edit=memory">
          <span className="fit-setting-lead">
            <span className="fit-setting-icon" data-tone="water" aria-hidden="true"><NavIcon name="coach" /></span>
            <span className="fit-setting-copy"><strong>{t.memory.title}</strong></span>
          </span>
          <span className="fit-setting-chevron" aria-hidden="true"><NavIcon name="forward" /></span>
        </Link>}
      </div>
    </section>
    <section className="fit-setting-group" aria-labelledby="fit-settings-account">
      <h2 id="fit-settings-account">{t.settings.account}</h2>
      <div className="fit-setting-list">
        <Link className="fit-setting-row" href="/account?edit=data">
          <span className="fit-setting-lead">
            <span className="fit-setting-icon" data-tone="water" aria-hidden="true"><NavIcon name="journal" /></span>
            <span className="fit-setting-copy"><strong>{t.myData.title}</strong></span>
          </span>
          <span className="fit-setting-chevron" aria-hidden="true"><NavIcon name="forward" /></span>
        </Link>
        <Link className="fit-setting-row" href="/account/security">
          <span className="fit-setting-lead">
            <span className="fit-setting-icon" aria-hidden="true"><NavIcon name="eye" /></span>
            <span className="fit-setting-copy"><strong>{t.security.title}</strong><small>{t.settings.securityHint}</small></span>
          </span>
          <span className="fit-setting-chevron" aria-hidden="true"><NavIcon name="forward" /></span>
        </Link>
        {family && <Link className="fit-setting-row" href="/account/family">
          <span className="fit-setting-lead">
            <span className="fit-setting-icon" data-tone="water" aria-hidden="true"><NavIcon name="qr" /></span>
            <span className="fit-setting-copy"><strong>{t.security.family}</strong><small>{t.settings.familyHint}</small></span>
          </span>
          <span className="fit-setting-chevron" aria-hidden="true"><NavIcon name="forward" /></span>
        </Link>}
        <SignOutButton asRow />
      </div>
      {familyError && <><Notice status="alert">{familyError}</Notice>
        <button className="secondary" onClick={() => setFamilyAttempt(current => current + 1)}>{t.retry}</button></>}
    </section>
    {stage !== "verify_email" && <AIPreferences />}
    <section className="fit-setting-group" aria-labelledby="fit-settings-help">
      <h2 id="fit-settings-help">{t.settings.help}</h2>
      <div className="fit-setting-list">
        <a className="fit-setting-row" href={localizedPaths.privacy[locale]}>
          <span className="fit-setting-lead">
            <span className="fit-setting-icon" data-tone="water" aria-hidden="true"><NavIcon name="check" /></span>
            <span className="fit-setting-copy"><strong>{t.legal.privacy.title}</strong></span>
          </span>
          <span className="fit-setting-chevron" aria-hidden="true"><NavIcon name="forward" /></span>
        </a>
        <a className="fit-setting-row" href={localizedPaths.terms[locale]}>
          <span className="fit-setting-lead">
            <span className="fit-setting-icon" aria-hidden="true"><NavIcon name="journal" /></span>
            <span className="fit-setting-copy"><strong>{t.legal.terms.title}</strong></span>
          </span>
          <span className="fit-setting-chevron" aria-hidden="true"><NavIcon name="forward" /></span>
        </a>
        <a className="fit-setting-row" href={localizedPaths.guide[locale]}>
          <span className="fit-setting-lead">
            <span className="fit-setting-icon" data-tone="water" aria-hidden="true"><NavIcon name="today" /></span>
            <span className="fit-setting-copy"><strong>{t.entry.guide}</strong></span>
          </span>
          <span className="fit-setting-chevron" aria-hidden="true"><NavIcon name="forward" /></span>
        </a>
      </div>
    </section>
  </>;
}
