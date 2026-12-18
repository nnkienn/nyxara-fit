import { useEffect, useState } from "react";
import { apiData, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { useFitCopy } from "@/i18n/copy";

type Report = components["schemas"]["ActivityReport"];

// nnkienn: dùng một nơi gọi API báo cáo, hỗ trợ include_activities khi cần danh sách vận động kèm theo
export async function loadActivityReport(
  profileId: string,
  period: Report["period"],
  day?: string,
  signal?: AbortSignal,
  includeActivities?: boolean,
) {
  return apiData(await browserApi.GET("/profiles/{profile_id}/reports", {
    params: {
      path: { profile_id: profileId },
      query: { period, day, include_activities: includeActivities || undefined },
    },
    signal,
  }));
}

// nnkienn: đọc cùng báo cáo đã tính sẵn cho Hôm nay, Tập luyện và Báo cáo
export function useActivityReport(
  profileId: string | undefined,
  period: Report["period"] | "weekly-summary",
  day?: string,
  version?: number,
  includeActivities?: boolean,
) {
  const { t } = useFitCopy();
  const [data, setData] = useState<{ report: Report; summary?: components["schemas"]["WeeklySummary"] }>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setData(undefined);
    setError("");
    if (!profileId) return;
    const controller = new AbortController();
    const { signal } = controller;
    // nnkienn: tổng kết tuần đã chứa báo cáo đầy đủ, tránh tải lại cùng kỳ
    const request = period === "weekly-summary"
      ? browserApi.GET("/profiles/{profile_id}/weekly-summary", {
        params: { path: { profile_id: profileId }, query: { day } }, signal,
      }).then(apiData).then(summary => ({ report: summary.report, summary }))
      : loadActivityReport(profileId, period, day, signal, includeActivities).then(report => ({ report }));
    void request.then(result => {
      if (!signal.aborted) setData(result);
    }).catch((failure: unknown) => {
      if (!signal.aborted) setError(errorText(failure, t.journal.reportLoadError, t.offline));
    });
    return () => controller.abort();
  }, [attempt, day, includeActivities, period, profileId, t.journal.reportLoadError, t.offline, version]);

  return { ...data, error, retry: () => setAttempt(current => current + 1) };
}

// nnkienn: chèn số đã hoàn tất và mục tiêu do API trả vào câu tiến độ tuần
export function weekProgressText(template: string, locale: string, report?: Report, goal?: number | null) {
  if (!report || goal == null) return;
  const number = new Intl.NumberFormat(locale);
  return template.replace("{done}", number.format(report.current.totals.completed_workouts))
    .replace("{planned}", number.format(goal));
}
