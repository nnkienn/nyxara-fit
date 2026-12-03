"use client";

import { useEffect, useId, useState } from "react";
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
export function OAuthButtons({ purpose, linked = [], next = "/app", locale = "vi" }: {
  purpose: OAuthPurpose;
  linked?: Provider[];
  next?: OAuthProof["next"];
  locale?: Locale;
}) {
  const { t } = interfaceCopy(locale);
  const availabilityId = useId();
  const [available, setAvailable] = useState<Provider[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    void browserApi.GET("/auth/oauth/options").then((response) => {
      const options = apiData(response);
      setAvailable(signInProviders.filter((provider) => options[provider]));
    }).catch((failure: unknown) => setError(errorText(failure, t.error)));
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

  const providers = purpose === "login" ? signInProviders : (available ?? []).filter((provider) =>
    purpose === "delete" ? linked.includes(provider) : !linked.includes(provider));
  const showAvailability = purpose === "login" && available !== null && available.length < signInProviders.length;
  return <>
    {providers.length > 0 && <div className={purpose === "login" ? "oauth-buttons" : "actions"}>
      {providers.map((provider) => <button key={provider} type="button" className="secondary oauth-button"
        disabled={busy || !available?.includes(provider)} aria-describedby={showAvailability && !available.includes(provider) ? availabilityId : undefined}
        onClick={() => begin(provider)}>
        <span className="oauth-icon" aria-hidden="true">
          <Image src={logos[provider]} width={provider === "apple" ? 42 : 32}
            height={provider === "apple" ? 42 : 32} alt="" unoptimized />
        </span>
        {purpose === "link" ? t.security.linkProvider : t.security.continueWith} {t.security[provider]}
      </button>)}
      {showAvailability && <small id={availabilityId} className="muted">{t.security.providerUnavailable}</small>}
    </div>}
    {error && <Notice status="alert">{error}</Notice>}
  </>;
}
