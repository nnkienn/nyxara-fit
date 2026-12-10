import { useEffect, useState } from "react";
import { apiData, nutritionDayLabel, weeklyNutrition, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Loading, Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";

// nnkienn: tổng kết tuần chỉ dùng số liệu và phân loại của backend
export function WeeklyNutrition({ profileId, day, dayOnly }: { profileId: string; day?: string; dayOnly?: boolean }) {
  const { t, locale } = useFitCopy();
  const [summary, setSummary] = useState<components["schemas"]["WeeklySummary"]>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setSummary(undefined);
    setError("");
    void browserApi.GET("/profiles/{profile_id}/weekly-summary", {
      params: { path: { profile_id: profileId }, query: { day } }, signal,
    }).then(apiData).then(result => {
      if (!signal.aborted) setSummary(result);
    }).catch(failure => {
      if (!signal.aborted) setError(errorText(failure, t.journal.reportLoadError, t.offline));
    });
    return () => controller.abort();
  }, [profileId, day, attempt, t.journal.reportLoadError, t.offline]);

  if (dayOnly) {
    const point = summary?.nutrition?.days.find(entry => entry.day === (day ?? summary.report.current.through_day));
    return point?.status === "possibly_underlogged" ? <Notice>{t.nutrition.possibly_underlogged}</Notice> : null;
  }
  if (summary && !summary.nutrition) return null;
  return <section className="panel flow">
    <h2>{t.nutrition.weekly}</h2>
    {error ? <><Notice status="alert">{error}</Notice><button className="secondary" onClick={() => setAttempt(value => value + 1)}>{t.retry}</button></>
      : !summary ? <Loading /> : <>
        <dl className="fit-report-values">
          {weeklyNutrition(summary, t, locale).map(([label, value]) =>
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
        {locale === "vi" && <p>{summary.message}</p>}
        <ul>{summary.nutrition?.days.map(entry => <li key={entry.day}>{nutritionDayLabel(entry, t, locale)}</li>)}</ul>
      </>}
  </section>;
}
