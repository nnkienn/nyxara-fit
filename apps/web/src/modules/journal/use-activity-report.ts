import { useEffect, useState } from "react";
import { apiData, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { useFitCopy } from "@/i18n/copy";

type Report = components["schemas"]["ActivityReport"];

// nnkienn: dùng một nơi gọi API báo cáo, kể cả khi lịch nhật ký cần hai khoảng lọc
export async function loadActivityReport(profileId: string, period: Report["period"], day?: string, signal?: AbortSignal) {
  return apiData(await browserApi.GET("/profiles/{profile_id}/reports", {
    params: { path: { profile_id: profileId }, query: { period, day } }, signal,
  }));
}

// nnkienn: đọc cùng báo cáo đã tính sẵn cho Hôm nay, Tập luyện và Báo cáo
export function useActivityReport(profileId: string | undefined, period: Report["period"] | "weekly-summary", day?: string, version?: number) {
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
      : loadActivityReport(profileId, period, day, signal).then(report => ({ report }));
    void request.then(result => {
      if (!signal.aborted) setData(result);
    }).catch((failure: unknown) => {
      if (!signal.aborted) setError(errorText(failure, t.journal.reportLoadError, t.offline));
    });
    return () => controller.abort();
  }, [attempt, day, period, profileId, t.journal.reportLoadError, t.offline, version]);

  return { ...data, error, retry: () => setAttempt(current => current + 1) };
}

// nnkienn: lấy mục tiêu buổi mỗi tuần khi màn chưa tải hồ sơ sức khỏe
export function useWorkoutGoal(profileId: string | undefined) {
  const { t } = useFitCopy();
  const [goal, setGoal] = useState<number | null>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setGoal(undefined);
    setError("");
    if (!profileId) return;
    const controller = new AbortController();
    const { signal } = controller;
    void browserApi.GET("/profiles/{profile_id}/health", {
      params: { path: { profile_id: profileId } }, signal,
    }).then(apiData).then(result => {
      if (!signal.aborted) setGoal(result.health?.sessions_per_week ?? null);
    }).catch((failure: unknown) => {
      if (!signal.aborted) setError(errorText(failure, t.journal.reportLoadError, t.offline));
    });
    return () => controller.abort();
  }, [attempt, profileId, t.journal.reportLoadError, t.offline]);
  return { goal, error, retry: () => setAttempt(current => current + 1) };
}

// nnkienn: chèn số đã hoàn tất và mục tiêu do API trả vào câu tiến độ tuần
export function weekProgressText(template: string, locale: string, report?: Report, goal?: number | null) {
  if (!report || goal == null) return;
  const number = new Intl.NumberFormat(locale);
  return template.replace("{done}", number.format(report.current.totals.completed_workouts))
    .replace("{planned}", number.format(goal));
}
