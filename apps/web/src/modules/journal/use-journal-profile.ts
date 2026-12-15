"use client";

import { useEffect, useState } from "react";
import { apiData, FitApiError, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { useFitCopy } from "@/i18n/copy";
import { useRouter } from "@/i18n/navigation";

// nnkienn: dùng chung hồ sơ đã xác thực cho Nhật ký và Báo cáo ở cả hai chế độ
export function useJournalProfile() {
  const { t } = useFitCopy();
  const router = useRouter();
  const [profile, setProfile] = useState<components["schemas"]["ProfileResponse"]>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setError("");
    void Promise.all([browserApi.GET("/auth/session", { signal }), browserApi.GET("/profiles/me", { signal })])
      .then(([session, profile]) => {
        if (signal.aborted) return;
        const { destination } = apiData(session);
        if (destination !== "/app") return router.replace(destination);
        setProfile(apiData(profile));
      }).catch((failure: unknown) => {
        if (signal.aborted) return;
        if (failure instanceof FitApiError && failure.status === 401) router.replace("/login");
        else setError(errorText(failure, t.error));
      });
    return () => controller.abort();
  }, [attempt, router, t.error]);

  return { profile, error, retry: () => setAttempt(current => current + 1) };
}

// nnkienn: giới hạn lịch và đường dẫn báo cáo theo ngày nhật ký của hồ sơ
export function useJournalToday(profileId?: string) {
  const { t } = useFitCopy();
  const router = useRouter();
  const [today, setToday] = useState<string>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!profileId) return;
    const controller = new AbortController();
    const { signal } = controller;
    setError("");
    void browserApi.GET("/water-logs", { params: { query: { limit: 1 } }, signal }).then(apiData)
      .then(current => { if (!signal.aborted) setToday(current.day); }).catch((failure: unknown) => {
        if (signal.aborted) return;
        if (failure instanceof FitApiError && failure.status === 401) router.replace("/login");
        else setError(errorText(failure, t.error, t.offline));
      });
    return () => controller.abort();
  }, [attempt, profileId, router, t.error, t.offline]);

  return { today, error, retry: () => setAttempt(current => current + 1) };
}
