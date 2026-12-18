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

  return { profile, today: profile?.today, error, retry: () => setAttempt(current => current + 1) };
}
