"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { NavIcon, Notice, Shell } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { Link } from "@/i18n/navigation";
import { ActivityReport, ReportLoading } from "../components/activity-report";
import { useJournalProfile, useJournalToday } from "../use-journal-profile";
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

// nnkienn: chỉ đọc bộ lọc URL cho báo cáo cá nhân ở chế độ Tiêu chuẩn
function PersonalReport({ profileId }: { profileId: string }) {
  const params = useSearchParams();
  const { t } = useFitCopy();
  const [initialDay] = useState(() => params.get("day"));
  const { today, error, retry } = useJournalToday(initialDay ? profileId : undefined);
  if (error) return <><Notice status="alert">{error}</Notice><button className="secondary" onClick={retry}>{t.retry}</button></>;
  if (initialDay && !today) return <ReportLoading />;
  return <ActivityReport profileId={profileId} query={params} initialDay={initialDay && today && initialDay <= today ? initialDay : undefined} />;
}

// nnkienn: báo cáo theo chế độ của cùng hồ sơ đã xác thực
export function ReportsPage() {
  const { t } = useFitCopy();
  const { profile, error, retry } = useJournalProfile();
  if (profile?.ui_mode === "simple") return <SimpleReport profileId={profile.id} />;

  return <Shell appChrome navigation={profile ? "today" : undefined}>
    <div className="flow fit-reports">
      <header className="fit-reports-title">
        <Link href="/app"><NavIcon name="back" />{t.dashboard.today}</Link>
        <h1>{t.journal.yourProgress}</h1>
      </header>
      {error ? <><Notice status="alert">{error}</Notice><button className="secondary" onClick={retry}>{t.retry}</button></>
        : <Suspense fallback={<ReportLoading />}>
          {profile ? <PersonalReport profileId={profile.id} /> : <ReportLoading />}
        </Suspense>}
    </div>
  </Shell>;
}
