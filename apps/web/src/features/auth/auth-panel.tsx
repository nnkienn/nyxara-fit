"use client";

import { useState, type FormEvent } from "react";
import { apiData, standard as t, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "../../api/browser-api";
import { Notice } from "../../ui/shell";

type Credentials = components["schemas"]["Credentials"];

// nnkienn: đăng ký, xác minh bằng mã và đăng nhập với cookie web
export function AuthPanel({ signedIn, initialMode = "login" }: {
  signedIn: () => Promise<void>;
  initialMode?: "login" | "register";
}) {
  const [mode, setMode] = useState(initialMode);
  const [pending, setPending] = useState<{ id: string; credentials: Credentials }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // nnkienn: chỉ giữ thông tin đăng ký trong bộ nhớ đến khi xác minh
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setError("");
    setBusy(true);
    try {
      if (pending) {
        apiData(await browserApi.POST("/auth/verify-email", {
          body: { registration_id: pending.id, code: String(fields.get("code")) },
        }));
        apiData(await browserApi.POST("/auth/login", { body: pending.credentials }));
        setPending(undefined);
        await signedIn();
        return;
      }
      const body = { email: String(fields.get("email")), password: String(fields.get("password")) };
      if (mode === "register") {
        const result = apiData(await browserApi.POST("/auth/register", { body }));
        setPending({ id: result.registration_id, credentials: body });
      } else {
        apiData(await browserApi.POST("/auth/login", { body }));
        await signedIn();
      }
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  const title = pending ? t.verify : mode === "login" ? t.login : t.register;
  return (
    <section className="auth-shell">
      <div className="auth-cover">
        <div className="pulse" aria-hidden="true"><span /><span /><span /></div>
        <p>{t.brand}</p>
        <h2>{t.tagline}</h2>
      </div>
      <div className="auth-card panel">
        <h1>{title}</h1>
        {pending && <p className="muted">{t.verificationDescription}</p>}
        <form onSubmit={submit} className="flow">
          {pending ? (
            <label>{t.verificationCode}<input name="code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required /></label>
          ) : <>
            <label>{t.email}<input name="email" type="email" autoComplete="email" required /></label>
            <label>{t.password}<input name="password" type="password" maxLength={128}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              minLength={mode === "register" ? 8 : undefined} required /></label>
            {mode === "register" && <small>{t.passwordHint}</small>}
          </>}
          {error && <Notice status="alert">{error}</Notice>}
          <button className="button" disabled={busy}>{busy ? t.loading : pending ? t.confirmCode : title}</button>
        </form>
        <button className="text-button" disabled={busy} onClick={() => {
          setError(""); setPending(undefined); setMode(mode === "login" && !pending ? "register" : "login");
        }}>{pending || mode === "register" ? t.login : t.register}</button>
      </div>
    </section>
  );
}
