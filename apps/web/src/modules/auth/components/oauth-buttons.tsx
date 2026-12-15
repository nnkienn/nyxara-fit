"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { apiData, interfaceCopy, type Locale } from "@nyxara-fit/shared";
import googleLogo from "../../../../../../packages/shared/assets/sign-in-google.png";
import appleLogo from "../../../../../../packages/shared/assets/sign-in-apple.png";
import { browserApi, errorText } from "@/client/api";
import { useConfirmation } from "@/components/layout/confirm-dialog";
import { Notice } from "@/components/layout/shell";

import { startOAuth, unlinkOAuth, type OAuthProof, type OAuthPurpose, type Provider } from "../services/oauth";

const signInProviders = ["apple", "google", "facebook"] as const;

// nnkienn: chỉ đưa người dùng đến nhà cung cấp khả dụng, giữ verifier trong đúng tab
export function OAuthButtons({
  purpose,
  linked = [],
  next = "/app",
  locale = "vi",
  asRows = false,
  canUnlink = false,
  onChanged,
}: {
  purpose: OAuthPurpose;
  linked?: Provider[];
  next?: OAuthProof["next"];
  locale?: Locale;
  asRows?: boolean;
  canUnlink?: boolean;
  onChanged?: () => Promise<void>;
}) {
  const { t } = interfaceCopy(locale);
  const { requestConfirmation, confirmation } = useConfirmation();
  const [available, setAvailable] = useState<Provider[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    void browserApi.GET("/auth/oauth/options").then((response) => {
      const options = apiData(response);
      setAvailable(signInProviders.filter((provider) => options[provider]));
    }).catch((failure: unknown) => {
      setAvailable([]);
      setError(errorText(failure, t.error));
    });
  }, [t.error]);

  // nnkienn: dùng endpoint riêng cho đăng nhập, liên kết hoặc xác thực lại trước khi xóa
  async function begin(provider: Provider) {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      window.location.assign(await startOAuth(provider, purpose, next, locale));
    } catch (failure) {
      setError(errorText(failure, t.error));
      setBusy(false);
    }
  }

  // nnkienn: hỏi xác nhận trước khi gỡ liên kết phương thức đăng nhập ngoài
  async function unlink(provider: Provider) {
    if (!await requestConfirmation(t.security.confirmUnlink, t.security.unlinkProvider, true)) return;
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await unlinkOAuth(provider);
      setNotice(t.security.unlinkedProvider);
      await onChanged?.();
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  // nnkienn: biểu tượng chuẩn thương hiệu cho Apple, Google và Facebook
  function logo(provider: Provider) {
    if (provider === "facebook") {
      return <span className="oauth-icon oauth-icon-facebook" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
          <path d="M13.5 21v-7.5h2.5l.4-3h-2.9V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.8 1.4-3.8 3.9v2.3H8v3h2.5V21h3z" />
        </svg>
      </span>;
    }
    const size = provider === "apple" ? 42 : 32;
    return <span className={`oauth-icon oauth-icon-${provider}`} aria-hidden="true">
      <Image src={provider === "apple" ? appleLogo : googleLogo} width={size} height={size} alt="" unoptimized />
    </span>;
  }

  if (asRows && purpose === "link") return <>
    {signInProviders.filter(provider => linked.includes(provider) || available?.includes(provider)).map(provider =>
      <div className="fit-setting-row" key={provider}>
        <span className="fit-setting-lead">
          <span className="fit-setting-icon">{logo(provider)}</span>
          <strong>{t.security[provider]}</strong>
        </span>
        {linked.includes(provider)
          ? <span className="actions">
            <span className="fit-setting-status-pill" data-on>{t.security.providerLinked}</span>
            {canUnlink && <button type="button" className="secondary" disabled={busy} onClick={() => void unlink(provider)}
              aria-label={t.security.unlinkProvider + " " + t.security[provider]}>{t.security.unlinkProvider}</button>}
          </span>
          : <button type="button" className="secondary" disabled={busy} onClick={() => void begin(provider)}
            aria-label={t.security.linkProvider + " " + t.security[provider]}>{t.security.linkProvider}</button>}
      </div>)}
    {notice && <Notice>{notice}</Notice>}
    {error && <Notice status="alert">{error}</Notice>}
    {confirmation}
  </>;

  // nnkienn: chỉ hiển thị nhà cung cấp đang bật trên máy chủ, tránh nút vô hiệu hóa vĩnh viễn
  const providers = (available ?? []).filter(provider => purpose === "login" ||
    (purpose === "delete" ? linked.includes(provider) : !linked.includes(provider)));
  return <>
    {providers.length > 0 && <div className={purpose === "login" ? "oauth-buttons" : "actions"}>
      {providers.map((provider) => <button key={provider} type="button"
        className={`secondary oauth-button oauth-button-${provider}`}
        disabled={busy} onClick={() => void begin(provider)}>
        {logo(provider)}
        <span>{purpose === "link" ? t.security.linkProvider : t.security.continueWith} {t.security[provider]}</span>
      </button>)}
    </div>}
    {error && <Notice status="alert">{error}</Notice>}
    {confirmation}
  </>;
}
