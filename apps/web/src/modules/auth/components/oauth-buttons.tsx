"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { apiData, interfaceCopy, type Locale } from "@nyxara-fit/shared";
import googleLogo from "../../../../../../packages/shared/assets/sign-in-google.png";
import appleLogo from "../../../../../../packages/shared/assets/sign-in-apple.png";
import { browserApi, errorText } from "@/client/api";
import { Notice } from "@/components/layout/shell";

import { startOAuth, type OAuthProof, type OAuthPurpose, type Provider } from "../services/oauth";

const logos = { google: googleLogo, apple: appleLogo };
const signInProviders = ["google", "apple"] as const;

// nnkienn: chỉ đưa người dùng đến nhà cung cấp khả dụng, giữ verifier trong đúng tab
export function OAuthButtons({ purpose, linked = [], next = "/app", locale = "vi", asRows = false }: {
  purpose: OAuthPurpose;
  linked?: Provider[];
  next?: OAuthProof["next"];
  locale?: Locale;
  asRows?: boolean;
}) {
  const { t } = interfaceCopy(locale);
  const [available, setAvailable] = useState<Provider[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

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
    setBusy(true);
    try {
      window.location.assign(await startOAuth(provider, purpose, next));
    } catch (failure) {
      setError(errorText(failure, t.error));
      setBusy(false);
    }
  }

  // nnkienn: dùng chung biểu tượng nhà cung cấp ở nút đăng nhập và hàng liên kết
  function logo(provider: Provider) {
    const size = provider === "apple" ? 42 : 32;
    return <span className="oauth-icon" aria-hidden="true">
      <Image src={logos[provider]} width={size} height={size} alt="" unoptimized />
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
          ? <span className="fit-setting-status-pill" data-on>{t.security.providerLinked}</span>
          : <button type="button" className="secondary" disabled={busy} onClick={() => begin(provider)}
            aria-label={t.security.linkProvider + " " + t.security[provider]}>{t.security.linkProvider}</button>}
      </div>)}
    {error && <Notice status="alert">{error}</Notice>}
  </>;

  // nnkienn: giữ chỗ nút đăng nhập bằng nút khóa trong lúc chờ danh sách để bố cục không bị đẩy
  const providers = (available ?? (purpose === "login" ? signInProviders : [])).filter(provider => purpose === "login" ||
    (purpose === "delete" ? linked.includes(provider) : !linked.includes(provider)));
  return <>
    {providers.length > 0 && <div className={purpose === "login" ? "oauth-buttons" : "actions"} aria-busy={available === null || undefined}>
      {providers.map((provider) => <button key={provider} type="button" className="secondary oauth-button"
        disabled={busy || available === null} onClick={() => begin(provider)}>
        {logo(provider)}
        {purpose === "link" ? t.security.linkProvider : t.security.continueWith} {t.security[provider]}
      </button>)}
    </div>}
    {error && <Notice status="alert">{error}</Notice>}
  </>;
}
