"use client";

import { useConfirmation } from "@/components/layout/confirm-dialog";
import { useFitCopy } from "@/i18n/copy";
import { getPathname, Link } from "@/i18n/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { apiData, type components } from "@nyxara-fit/shared";
import { browserSets } from "@/modules/workout/browser-sets";
import { clearLocalWorkout } from "@/modules/workout/set-queue";
import { browserApi, errorText } from "@/client/api";
import { Notice, Shell } from "@/components/layout/shell";
import { withdrawConsent } from "@/modules/settings/withdraw-consent";
import { inviteKey } from "../components/invite-capture";
import { takeOAuthProof, type OAuthProof } from "../services/oauth";

// nnkienn: nhận lại quyền điều khiển sau xác thực mà không chuyền token qua URL
export default function OAuthReturn() {
  const { requestConfirmation, confirmation } = useConfirmation();
  const { t, locale } = useFitCopy();
  const started = useRef(false);
  const [proof, setProof] = useState<OAuthProof>();
  const [challenge, setChallenge] = useState<string>();
  const [requiresCode, setRequiresCode] = useState<boolean>();
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");

  // nnkienn: chuyển vào bước hai khi backend yêu cầu trước khi cấp phiên
  function acceptLogin(result: components["schemas"]["SessionResponse"] | components["schemas"]["MfaLogin"], next: OAuthProof["next"]) {
    if ("mfa_challenge" in result) setChallenge(result.mfa_challenge);
    else window.location.replace(getPathname({ locale, href: result.mfa_enrollment_required ? "/account/security" : next }));
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      try {
        const state = takeOAuthProof();
        setProof(state);
        const body = { state: state.state, verifier: state.verifier };
        if (state.purpose === "link") {
          apiData(await browserApi.POST("/auth/oauth/complete-link", { body }));
          window.location.replace(getPathname({ locale, href: "/account/security" }));
        } else if (state.purpose === "delete" || state.purpose === "withdraw") {
          setRequiresCode(apiData(await browserApi.GET("/auth/2fa")).enabled);
        } else {
          const result = apiData(await browserApi.POST("/auth/oauth/complete", {
            body: { ...body, invite_code: sessionStorage.getItem(inviteKey) },
          }));
          sessionStorage.removeItem(inviteKey);
          acceptLogin(result, state.next);
        }
      } catch (failure) {
        setError(errorText(failure, t.security.providerRetry));
      } finally {
        setBusy(false);
      }
    })();
  }, []);

  // nnkienn: yêu cầu xác nhận xóa hoặc mã thứ hai sau khi trở về từ nhà cung cấp
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!proof) return;
    const code = String(new FormData(event.currentTarget).get("code") ?? "").trim();
    if (proof.purpose === "withdraw" && !await requestConfirmation(t.myData.confirm, t.myData.withdraw)) return;
    if (proof.purpose === "delete" && !await requestConfirmation(t.security.deleteConfirm, t.security.deleteAccount, true)) return;
    setBusy(true);
    setError("");
    try {
      if (proof.purpose === "withdraw" && proof.profileId) {
        await withdrawConsent(proof.profileId, locale, {
          state: proof.state, verifier: proof.verifier, code: requiresCode ? code : undefined,
        });
      } else if (proof.purpose === "delete") {
        const profile = apiData(await browserApi.GET("/profiles/me"));
        apiData(await browserApi.POST("/auth/oauth/complete-delete", { body: {
          state: proof.state, verifier: proof.verifier, code: requiresCode ? code : undefined,
        } }));
        clearLocalWorkout(browserSets, profile.id);
        setDone(true);
        setProof(undefined);
      } else if (challenge) {
        acceptLogin(apiData(await browserApi.POST("/auth/login/mfa", { body: { challenge, code } })), proof.next);
      }
    } catch (failure) {
      setError(errorText(failure, t.security.providerRetry));
    } finally {
      setBusy(false);
    }
  }

  const removing = proof?.purpose === "delete" && requiresCode !== undefined;
  const withdrawing = proof?.purpose === "withdraw";
  return <Shell simple={withdrawing}><section className="panel narrow flow">
    <h1>{withdrawing ? t.myData.withdraw : removing || done ? t.security.deleteTitle : challenge ? t.security.twoFactor : t.login}</h1>
    {error && <Notice status="alert">{error}</Notice>}
    {done && <Notice>{t.security.deleteDone}</Notice>}
    {busy && <Notice>{t.security.providerWaiting}</Notice>}
    {(removing || challenge || (withdrawing && requiresCode !== undefined)) && !done && <form method="post" className="flow" onSubmit={submit}>
      {withdrawing && <p>{t.myData.details}</p>}
      {removing && <p>{t.security.deleteDetails}</p>}
      {(challenge || requiresCode) && <label>{t.security.twoFactorCode}<input name="code"
        autoComplete="one-time-code" minLength={6} maxLength={16} required /></label>}
      <button className={removing ? "danger-button" : "button"} disabled={busy} aria-disabled={busy || undefined} aria-busy={busy || undefined}>{withdrawing ? t.myData.withdraw : removing ? t.security.deleteAccount : t.confirmCode}</button>
    </form>}
    <Link className={withdrawing ? "secondary" : undefined} href={withdrawing ? "/account" : removing ? "/delete-account" : "/login"}>{t.back}</Link>
    {confirmation}
  </section></Shell>;
}
