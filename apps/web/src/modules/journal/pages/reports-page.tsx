"use client";

import { Notice, Shell } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { Link } from "@/i18n/navigation";
import { ActivityReport } from "../components/activity-report";
import { useJournalProfile } from "../use-journal-profile";

// nnkienn: chọn báo cáo cá nhân từ phiên hiện tại
export function ReportsPage() {
  const { t } = useFitCopy();
  const { profileId, error, retry } = useJournalProfile();

  return <Shell appChrome navigation={profileId ? "reports" : undefined}>
    <div className="flow fit-journal">
      <Link className="back" href="/app/journal">{t.journal.title}</Link>
      <header className="fit-settings-heading"><h1>{t.journal.reports}</h1><p>{t.journal.reportsHint}</p></header>
      {error && <><Notice status="alert">{error}</Notice><button className="secondary" onClick={retry}>{t.retry}</button></>}
      {!profileId && !error && <Notice>{t.loading}</Notice>}
      {profileId && <ActivityReport profileId={profileId} />}
    </div>
  </Shell>;
}
