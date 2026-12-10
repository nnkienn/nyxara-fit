"use client";

import Image from "next/image";
import { useEffect } from "react";
import { apiData, interfaceCopy, type Locale } from "@nyxara-fit/shared";
import { localizedPaths } from "@/app/localized-paths";
import { browserApi } from "@/client/api";
import { AppearanceControl } from "@/components/layout/appearance-control";
import { LanguageSwitch } from "@/components/layout/language-switch";
import { useRouter } from "@/i18n/navigation";
import { Loading, Notice, Shell } from "@/components/layout/shell";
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

  return <div className="auth-page">
    <Shell actions={<><AppearanceControl compact /><LanguageSwitch paths={localizedPaths[mode]} /></>}>
      <div className="auth-entry">
        <div className="auth-entry-form">
          {!session || destination ? <Loading /> : <>
            {session.failed && <Notice status="alert">{t.error}</Notice>}
            <AuthPanel locale={locale} initialMode={mode} standalone signedIn={signedIn} />
          </>}
        </div>
        <Image className="auth-entry-photo" src="/images/nyxara-fit-together.webp" alt=""
          width={1080} height={1350} preload sizes="(min-width: 1160px) 560px, (min-width: 840px) 48vw, 1px" />
      </div>
    </Shell>
  </div>;
}
