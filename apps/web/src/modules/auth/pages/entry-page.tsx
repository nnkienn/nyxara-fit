"use client";

import { useEffect } from "react";
import { apiData, interfaceCopy, type Locale } from "@nyxara-fit/shared";
import { localizedPaths } from "@/app/localized-paths";
import { browserApi } from "@/client/api";
import { LanguageSwitch } from "@/components/layout/language-switch";
import { useRouter } from "@/i18n/navigation";
import { Notice, Shell } from "@/components/layout/shell";
import { AuthPanel } from "../components/auth-panel";
import { useWebSession } from "../hooks/use-web-session";

// nnkienn: đi qua lối vào chung sau khi web nhận cookie phiên
export function EntryPage({ mode = "login", locale = "vi" }: { mode?: "login" | "register"; locale?: Locale }) {
  const { t } = interfaceCopy(locale);
  const router = useRouter();
  const session = useWebSession();
  const destination = session?.entry?.destination;

  useEffect(() => {
    if (destination) router.replace(destination);
  }, [destination, router]);

  // nnkienn: xác nhận cookie vừa cấp mở được phiên và dùng đích do API trả
  async function signedIn() {
    const entry = apiData(await browserApi.GET("/auth/session"));
    router.replace(entry.destination);
  }

  return <Shell actions={<LanguageSwitch paths={localizedPaths[mode]} />}>
    {!session || destination ? <Notice>{t.loading}</Notice> : <>
      {session.failed && <Notice status="alert">{t.error}</Notice>}
      <AuthPanel locale={locale} initialMode={mode} standalone signedIn={signedIn} />
    </>}
  </Shell>;
}
