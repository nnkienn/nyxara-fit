"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { interfaceCopy, type Locale } from "@nyxara-fit/shared";
import { localizedPaths } from "@/app/localized-paths";
import { NavIcon, Notice } from "@/components/layout/shell";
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
  const { mode, pending, challenge, busy, email, error, fieldErrors, notice, submit, resend, switchMode } =
    useAuthPanel({ signedIn, initialMode, allowRegistration, standalone, t });
  const [showPassword, setShowPassword] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const title = challenge ? t.security.twoFactor : pending ? t.verify : mode === "login" ? t.login : t.register;
  const description = challenge ? t.security.twoFactorPrompt : pending ? t.entry.verificationSent.replace("{email}", pending.email)
    : mode === "login" ? (allowRegistration ? t.entry.loginIntro : "") : t.entry.registerIntro;
  const ordinary = !pending && !challenge;
  const passwordAction = showPassword ? t.entry.hidePassword : t.entry.showPassword;

  useEffect(() => {
    if (pending || challenge) heading.current?.focus();
    setShowPassword(false);
  }, [pending, challenge, mode]);
  useEffect(() => {
    if (Object.keys(fieldErrors).length) form.current?.querySelector<HTMLInputElement>('[aria-invalid="true"]')?.focus();
  }, [fieldErrors]);

  // nnkienn: liên kết lỗi và gợi ý với ô nhập tương ứng
  function feedback(name: keyof typeof fieldErrors, hint?: string) {
    return {
      "aria-invalid": fieldErrors[name] ? true : undefined,
      "aria-describedby": [hint, fieldErrors[name] && `${id}-${name}-error`].filter(Boolean).join(" ") || undefined,
    };
  }

  // nnkienn: thông báo lỗi có mã để trình đọc màn hình đọc cùng trường
  function fieldError(name: keyof typeof fieldErrors) {
    return fieldErrors[name] && <p className="coach-field-error" id={`${id}-${name}-error`} role="alert">{fieldErrors[name]}</p>;
  }

  return <section className="auth-shell">
    <div className="auth-card">
      <div className="auth-heading">
        <h1 ref={heading} tabIndex={-1}>{title}</h1>
        {description && <p className="muted">{description}</p>}
      </div>
      <form ref={form} method="post" key={pending?.id ?? String(challenge) + mode} onSubmit={submit}
        className="flow" aria-busy={busy} noValidate={!ordinary || mode === "register"}>
        {challenge ? (
          <label>{t.security.twoFactorCode}<input name="code" autoComplete="one-time-code"
            autoCapitalize="none" spellCheck={false} minLength={6} maxLength={16} required {...feedback("code")} /></label>
        ) : pending ? (
          <label>{t.verificationCode}<input name="code" autoComplete="one-time-code"
            inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required {...feedback("code")} /></label>
        ) : <>
          <label>{t.email}<input name="email" type="email" autoComplete={mode === "login" ? "username" : "email"} defaultValue={email} maxLength={254}
            required {...feedback("email")} /></label>
          {fieldError("email")}
          <div className="password-field">
            <div className="password-label">
              <label htmlFor="entry-password">{t.password}</label>
              {mode === "login" && <Link className="text-button" href={localizedPaths.forgot[locale]}>{t.security.forgotPassword}</Link>}
            </div>
            <div className="password-input">
              <input id="entry-password" name="password" type={showPassword ? "text" : "password"} maxLength={128}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                {...feedback("password", mode === "register" ? "entry-password-hint" : undefined)}
                minLength={mode === "register" ? 8 : undefined} required />
              <button type="button" className="icon-button password-toggle" aria-label={passwordAction} aria-controls="entry-password"
                title={passwordAction} onClick={() => setShowPassword(value => !value)}>
                <NavIcon name={showPassword ? "eyeOff" : "eye"} />
              </button>
            </div>
          </div>
          {fieldError("password")}
          {mode === "register" && <small id="entry-password-hint">{t.passwordHint}</small>}
          {mode === "register" && <>
            <label className="check auth-legal-check">
              <input type="checkbox" name="legal" required {...feedback("legal")} />
              <span>{t.entry.legalAccept}</span>
            </label>
            {fieldError("legal")}
          </>}
        </>}
        {fieldError("code")}
        {error && <Notice status="alert">{error}</Notice>}
        {notice && <Notice>{notice}</Notice>}
        <button className="button" disabled={busy} aria-disabled={busy || undefined} aria-busy={busy || undefined}>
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
      {ordinary && <p className="muted auth-legal">
        {t.entry.legalNotice}{" "}
        <Link className="underline" href={localizedPaths.privacy[locale]}>{t.legal.privacy.title}</Link>
        {" · "}
        <Link className="underline" href={localizedPaths.terms[locale]}>{t.legal.terms.title}</Link>
      </p>}
      {ordinary && mode === "login" && allowRegistration &&
        <Link className="auth-family" href={localizedPaths.managed[locale]}>
          <NavIcon name="qr" />{t.security.managedLogin}<NavIcon name="forward" />
        </Link>}
      {ordinary && allowRegistration && <div className="auth-links">
        {standalone
          ? <><span>{mode === "login" ? t.entry.newAccount : t.entry.existingAccount}</span>
            <Link className="text-button" href={localizedPaths[mode === "login" ? "register" : "login"][locale]}>
              {mode === "login" ? t.register : t.login}
            </Link></>
          : <button className="text-button" disabled={busy} onClick={switchMode}>{mode === "login" ? t.register : t.login}</button>}
      </div>}
    </div>
  </section>;
}
