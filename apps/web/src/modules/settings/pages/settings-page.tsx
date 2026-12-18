"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { Link, useRouter } from "@/i18n/navigation";
import { ConfirmDialog } from "@/components/layout/confirm-dialog";
import { Loading, Notice, Shell } from "@/components/layout/shell";
import { SettingsLayout } from "@/modules/account/components/settings-layout";
import { ProfileForm, ScreeningForm, profileWizardKey } from "@/modules/health/components/health-forms";
import { StartingGoal } from "@/modules/onboarding/components/starting-goal";
import { useFitPage } from "@/modules/today/hooks/use-fit-page";
import { BillingPlan } from "../components/billing-plan";
import { GeneralSettings } from "../components/general-settings";
import { MyData } from "../components/my-data";
import { SettingsOverview } from "../components/settings-overview";
import { ReminderSettings } from "@/modules/notifications/pages/reminder-settings";
import { UserMemorySettings } from "../components/user-memory";
import { settingsSection, settingsSections } from "../settings-section";

// nnkienn: mở và quay lại từng mục theo URL trong cùng khung Cài đặt
export default function SettingsPage() {
  const model = useFitPage({ settings: true });
  const { profile, status, simple, t, easy, family, busy, error, load, content,
    modeDialog, changeMode, saveStartingGoal, setError } = model;
  const router = useRouter();
  const requested = useSearchParams().get("edit");
  const available = status && settingsSections(status, simple);
  const section = available && settingsSection(requested, available);

  useEffect(() => {
    if (section === "goal") setError("");
    content.current?.querySelector("h1")?.focus();
  }, [section, content, setError]);

  if (!profile || !status || !available) return <Shell appChrome>
    <section className="panel setup-card flow">
      <h1>{easy.settings}</h1>
      {error ? <><Notice status="alert">{error}</Notice><button className="button" onClick={load}>{t.retry}</button></>
        : <Loading />}
    </section>
  </Shell>;

  // nnkienn: cập nhật hồ sơ sau khi lưu và đóng biểu mẫu
  async function saved() {
    router.replace("/account");
    await load();
  }

  let title, description;
  let body;
  switch (section) {
    case "general":
      title = t.settings.general;
      description = t.settings.generalHint;
      body = <GeneralSettings model={{ ...model, profile, status }} available={available} />;
      break;
    case "profile":
      body = <ProfileForm id={profile.id} previous={status.health} options={status.options} today={profile.today} onSaved={saved} simple={simple} />;
      break;
    case "screening":
      body = <ScreeningForm id={profile.id} questions={status.options?.screening_questions} onSaved={saved} />;
      break;
    case "goal":
      title = t.startingGoal.title;
      description = t.startingGoal.question;
      body = <StartingGoal key={profile.id} simple={simple} editing current={status.starting_goal}
        busy={busy} error={error} onSave={saveStartingGoal} />;
      break;
    case "notifications":
      title = t.settings.reminders.title;
      description = t.settings.reminders.hint;
      body = <ReminderSettings key={profile.id} profile={profile.id} simple={simple} />;
      break;
    case "memory":
      title = t.memory.title;
      description = t.memory.choose;
      body = <UserMemorySettings key={profile.id} simple={simple} />;
      break;
    case "data":
    case "withdraw":
      title = section === "withdraw" ? t.myData.withdraw : t.myData.title;
      body = <MyData key={section} id={profile.id} simple={simple} withdraw={section === "withdraw"}
        onWithdraw={() => router.push("/account?edit=withdraw")} />;
      break;
    case "billing":
      body = <BillingPlan simple />;
      break;
    default:
      title = easy.settings;
      description = t.settings.description;
      body = <SettingsOverview model={{ ...model, profile, status }} available={available} />;
  }

  return <Shell appChrome simple={simple} navigation="settings" actions={simple &&
    <Link className="text-button" replace href={section === "withdraw" ? "/account?edit=data" : section ? "/account" : "/app"}>{easy.back}</Link>}>
    <div ref={content}>
      {simple ? body : <SettingsLayout section={section === "withdraw" ? "withdraw" : section ? "detail" : "overview"}
        title={title} description={description} family={family} onBack={section === "profile" ? () => {
          sessionStorage.removeItem(profileWizardKey(profile.id, simple, !!status.health));
        } : undefined}>
        {body}
      </SettingsLayout>}
    </div>
    <ConfirmDialog dialog={modeDialog} title={t.entry.changeMode}
      description={simple ? t.entry.confirmStandardMode : t.entry.confirmSimpleMode}
      confirm={t.entry.changeMode} onConfirm={changeMode} />
  </Shell>;
}
