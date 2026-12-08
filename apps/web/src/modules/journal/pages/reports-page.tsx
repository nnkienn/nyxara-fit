"use client";

import { Notice, Shell } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { Link } from "@/i18n/navigation";
import { ActivityReport } from "../components/activity-report";
import { useJournalProfile } from "../use-journal-profile";

// nnkienn: báo cáo nằm trong khu Cá nhân, quay lại Cài đặt
export function ReportsPage() {
  const { t, easy } = useFitCopy();
  const { profileId, error, retry } = useJournalProfile();

  return <Shell appChrome navigation={profileId ? "settings" : undefined}>
    <div className="flow fit-journal">
      <Link className="back" href="/account">{easy.settings}</Link>
      <header className="fit-settings-heading"><h1>{t.journal.reports}</h1><p>{t.journal.reportsHint}</p></header>
      {error && <><Notice status="alert">{error}</Notice><button className="secondary" onClick={retry}>{t.retry}</button></>}
      {!profileId && !error && <Notice>{t.loading}</Notice>}
      {profileId && <ActivityReport profileId={profileId} />}
    </div>
  </Shell>;
}
