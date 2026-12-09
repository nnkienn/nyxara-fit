"use client";

import { Loading, Notice, Shell } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { Link } from "@/i18n/navigation";
import { ActivityReport } from "../components/activity-report";
import { useJournalProfile } from "../use-journal-profile";
import { useActivityReport, useWorkoutGoal, weekProgressText } from "../use-activity-report";

// nnkienn: đọc tiến độ tuần bằng một câu và trở về Hôm nay
function SimpleReport({ profileId }: { profileId: string }) {
  const { t, easy, locale } = useFitCopy();
  const { report, error, retry } = useActivityReport(profileId, "week");
  const goal = useWorkoutGoal(profileId);
  const message = weekProgressText(easy.weekProgress, locale, report, goal.goal);
  return <Shell simple appChrome>
    <section className="panel narrow flow">
      <h1>{message ?? easy.weekReport}</h1>
      {(error || goal.error) ? <>
        <Notice status="alert">{error || goal.error}</Notice>
        <button className="secondary" onClick={() => { retry(); goal.retry(); }}>{t.retry}</button>
      </> : !message && <p role="status">{report && goal.goal === null ? easy.weekUnavailable : t.loading}</p>}
      <Link className="back" href="/app">{easy.back}</Link>
    </section>
  </Shell>;
}

// nnkienn: báo cáo theo chế độ của cùng hồ sơ đã xác thực
export function ReportsPage() {
  const { t, easy } = useFitCopy();
  const { profile, error, retry } = useJournalProfile();
  if (profile?.ui_mode === "simple") return <SimpleReport profileId={profile.id} />;

  return <Shell appChrome navigation={profile ? "settings" : undefined}>
    <div className="flow fit-journal">
      <Link className="back" href="/account">{easy.settings}</Link>
      <header className="fit-settings-heading"><h1>{t.journal.reports}</h1><p>{t.journal.reportsHint}</p></header>
      {error && <><Notice status="alert">{error}</Notice><button className="secondary" onClick={retry}>{t.retry}</button></>}
      {!profile && !error && <Loading />}
      {profile && <ActivityReport profileId={profile.id} />}
    </div>
  </Shell>;
}
