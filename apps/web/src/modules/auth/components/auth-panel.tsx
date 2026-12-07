"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { interfaceCopy, type Locale } from "@nyxara-fit/shared";
import { localizedPaths } from "@/app/localized-paths";
import { Notice } from "@/components/layout/shell";
import { useAuthPanel } from "../hooks/use-auth-panel";
import { OAuthButtons } from "./oauth-buttons";

// nnkienn: trình bày một bước xác thực rõ ràng và tự đưa tiêu điểm sang bước mới
export function AuthPanel({ signedIn, initialMode = "login", allowRegistration = true, standalone = false, locale = "vi" }: {
  signedIn: () => Promise<void>;
  initialMode?: "login" | "register";
  allowRegistration?: boolean;
  standalone?: boolean;
  locale?: Locale;
}) {
  const { t } = interfaceCopy(locale);
  const { mode, pending, challenge, busy, error, notice, submit, resend, switchMode } =
    useAuthPanel({ signedIn, initialMode, allowRegistration, t });
  const [showPassword, setShowPassword] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const title = challenge ? t.security.twoFactor : pending ? t.verify : mode === "login" ? t.login : t.register;
  const description = challenge ? t.security.twoFactorPrompt : pending ? t.verificationDescription
    : mode === "login" ? t.entry.securityIntro : t.entry.registerIntro;
  const ordinary = !pending && !challenge;
  const passwordAction = showPassword ? t.entry.hidePassword : t.entry.showPassword;

  useEffect(() => {
    if (pending || challenge) heading.current?.focus();
    setShowPassword(false);
  }, [pending, challenge, mode]);

  return <section className="auth-shell">
    <div className="auth-cover">
      <p>{t.entry.headline}<br />{t.entry.headlineAccent}</p>
    </div>
    <div className="auth-card">
      <div className="auth-heading">
        <h1 ref={heading} tabIndex={-1}>{title}</h1>
        <p className="muted">{description}</p>
      </div>
      {ordinary && mode === "login" && allowRegistration &&
        <Link className="secondary" href={localizedPaths.managed[locale]}>{t.security.managedLogin}</Link>}
      <form method="post" key={pending || String(challenge) + mode} onSubmit={submit} className="flow" aria-busy={busy}>
        {challenge ? (
          <label>{t.security.twoFactorCode}<input name="code" autoComplete="one-time-code"
            autoCapitalize="none" spellCheck={false} minLength={6} maxLength={16} required /></label>
        ) : pending ? (
          <label>{t.verificationCode}<input name="code" autoComplete="one-time-code"
            inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required /></label>
        ) : <>
          <label>{t.email}<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
          <div className="password-field">
            <div className="password-label">
              <label htmlFor="entry-password">{t.password}</label>
              {mode === "login" && <Link className="text-button" href={localizedPaths.forgot[locale]}>{t.security.forgotPassword}</Link>}
            </div>
            <div className="password-input">
              <input id="entry-password" name="password" type={showPassword ? "text" : "password"} maxLength={128}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                aria-describedby={mode === "register" ? "entry-password-hint" : undefined}
                minLength={mode === "register" ? 8 : undefined} required />
              <button type="button" className="icon-button password-toggle" aria-label={passwordAction} aria-controls="entry-password"
                title={passwordAction} onClick={() => setShowPassword(value => !value)}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"
                  strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  {showPassword
                    ? <path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.3 5.4A11.5 11.5 0 0 1 22 12a13 13 0 0 1-3 3.8M6.3 6.3A14.1 14.1 0 0 0 2 12s3.6 7 10 7a10 10 0 0 0 4.5-1.2" />
                    : <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>}
                </svg>
              </button>
            </div>
          </div>
          {mode === "register" && <small id="entry-password-hint">{t.passwordHint}</small>}
        </>}
        {error && <Notice status="alert">{error}</Notice>}
        {notice && <Notice>{notice}</Notice>}
        <button className="button" disabled={busy}>
          {busy ? t.loading : ordinary ? title : t.confirmCode}
        </button>
      </form>
      {pending && <div className="actions">
        <button className="text-button" disabled={busy} onClick={resend}>{t.entry.resend}</button>
        <button className="text-button" disabled={busy} onClick={switchMode}>{t.entry.changeEmail}</button>
      </div>}
      {challenge && <button className="text-button" disabled={busy} onClick={switchMode}>{t.security.cancel}</button>}
      {ordinary && (mode === "login" || standalone) && <OAuthButtons purpose="login" locale={locale}
        next={allowRegistration ? "/app" : "/delete-account"} />}
      {ordinary && allowRegistration && <div className="auth-links">
        {standalone
          ? <Link className="text-button" href={localizedPaths[mode === "login" ? "register" : "login"][locale]}>{mode === "login" ? t.register : t.login}</Link>
          : <button className="text-button" disabled={busy} onClick={switchMode}>{mode === "login" ? t.register : t.login}</button>}
      </div>}
    </div>
  </section>;
}
