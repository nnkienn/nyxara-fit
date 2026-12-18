"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { NavIcon, Notice, Shell } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { Link } from "@/i18n/navigation";
import { ActivityReport, ReportLoading } from "../components/activity-report";
import { useJournalProfile } from "../use-journal-profile";
import { useActivityReport, weekProgressText } from "../use-activity-report";

// nnkienn: đọc tiến độ tuần dùng thẳng planned_workouts từ báo cáo backend và trở về Hôm nay
function SimpleReport({ profileId }: { profileId: string }) {
  const { t, easy, locale } = useFitCopy();
  const { report, error, retry } = useActivityReport(profileId, "week");
  const planned = report?.planned_workouts ? report.planned_workouts : null;
  const message = weekProgressText(easy.weekProgress, locale, report, planned);
  return <Shell simple appChrome>
    <section className="panel narrow flow">
      <h1>{message ?? easy.weekReport}</h1>
      {error ? <>
        <Notice status="alert">{error}</Notice>
        <button className="secondary" onClick={retry}>{t.retry}</button>
      </> : !message && <p role="status">{report && planned === null ? easy.weekUnavailable : t.loading}</p>}
      <Link className="back" href="/app">{easy.back}</Link>
    </section>
  </Shell>;
}

// nnkienn: chỉ đọc bộ lọc URL cho báo cáo cá nhân ở chế độ Tiêu chuẩn dùng ngày hôm nay từ hồ sơ
function PersonalReport({ profileId, today }: { profileId: string; today: string }) {
  const params = useSearchParams();
  const [initialDay] = useState(() => params.get("day"));
  return <ActivityReport profileId={profileId} query={params} initialDay={initialDay && initialDay <= today ? initialDay : undefined} />;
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
          {profile ? <PersonalReport profileId={profile.id} today={profile.today} /> : <ReportLoading />}
        </Suspense>}
    </div>
  </Shell>;
}
