"use client";

import { AppearanceControl } from "@/components/layout/appearance-control";
import { LanguageSwitch } from "@/components/layout/language-switch";
import { NavIcon, Notice } from "@/components/layout/shell";
import { Link } from "@/i18n/navigation";
import { AIPreferences } from "@/modules/account/components/ai-preferences";
import type { useFitPage } from "@/modules/today/hooks/use-fit-page";
import type { settingsSections } from "../settings-section";
import { RescuePreference } from "./rescue-preference";

// nnkienn: gom hiển thị, ngôn ngữ, màu sắc, gần bữa, sở thích và quyền riêng tư AI vào đường dẫn Cài đặt chung
export function GeneralSettings({ model, available }: {
  available: ReturnType<typeof settingsSections>;
  model: ReturnType<typeof useFitPage> & {
    status: NonNullable<ReturnType<typeof useFitPage>["status"]>;
    profile: NonNullable<ReturnType<typeof useFitPage>["profile"]>;
  };
}) {
  const { t, error, busy, modeDialog, stage, status, simple } = model;

  return <>
    {error && <Notice status="alert">{error}</Notice>}
    <section className="fit-setting-group" aria-labelledby="fit-general-display">
      <h2 id="fit-general-display">{t.settings.preferences}</h2>
      <div className="fit-setting-list">
        <div className="fit-setting-row">
          <span className="fit-setting-lead">
            <span className="fit-setting-icon" aria-hidden="true"><NavIcon name="system" /></span>
            <span className="fit-setting-copy">
              <strong>{t.settings.appearance}</strong>
              {/* nnkienn: hiển thị đúng chế độ đang bật theo hồ sơ */}
              <small>{simple ? t.entry.simple : t.entry.standard}</small>
              {status.recommended_ui_mode === "simple" && <small>{t.entry.recommendedSimple}</small>}
            </span>
          </span>
          <button className="secondary" type="button" disabled={busy} aria-haspopup="dialog"
            onClick={() => modeDialog.current?.showModal()}>{t.entry.changeMode}</button>
        </div>
        <div className="fit-setting-row">
          <span className="fit-setting-lead">
            <span className="fit-setting-icon" data-tone="water" aria-hidden="true"><NavIcon name="globe" /></span>
            <span className="fit-setting-copy"><strong>{t.settings.language}</strong></span>
          </span>
          <LanguageSwitch full />
        </div>
        <AppearanceControl />
        {stage === "ready" && <RescuePreference />}
        {available.memory && <Link className="fit-setting-row" href="/account?edit=memory">
          <span className="fit-setting-lead">
            <span className="fit-setting-icon" data-tone="water" aria-hidden="true"><NavIcon name="coach" /></span>
            <span className="fit-setting-copy"><strong>{t.memory.title}</strong></span>
          </span>
          <span className="fit-setting-chevron" aria-hidden="true"><NavIcon name="forward" /></span>
        </Link>}
      </div>
    </section>
    {stage !== "verify_email" && <AIPreferences />}
  </>;
}
