"use client";

import type { Locale } from "@nyxara-fit/shared";
import { localizedPaths } from "@/app/localized-paths";
import { LanguageSwitch } from "@/components/layout/language-switch";
import { useRouter } from "next/navigation";
import { Shell } from "@/components/layout/shell";
import { AuthPanel } from "../components/auth-panel";

// nnkienn: đi qua lối vào chung sau khi web nhận cookie phiên
export function EntryPage({ mode = "login", locale = "vi" }: { mode?: "login" | "register"; locale?: Locale }) {
  const router = useRouter();
  return <Shell locale={locale} actions={<LanguageSwitch locale={locale} paths={localizedPaths[mode]} />}>
    <AuthPanel locale={locale} initialMode={mode} standalone signedIn={async () => router.replace("/app")} />
  </Shell>;
}
