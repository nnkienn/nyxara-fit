"use client";

import { useEffect, useState } from "react";
import { apiData, FitApiError } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { useFitCopy } from "@/i18n/copy";
import { useRouter } from "@/i18n/navigation";

// nnkienn: dùng chung hồ sơ đã xác thực cho Nhật ký và Báo cáo tiêu chuẩn
export function useJournalProfile() {
  const { t } = useFitCopy();
  const router = useRouter();
  const [profileId, setProfileId] = useState<string>();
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
        const me = apiData(profile);
        if (me.ui_mode === "simple") return router.replace("/app");
        setProfileId(me.id);
      }).catch((failure: unknown) => {
        if (signal.aborted) return;
        if (failure instanceof FitApiError && failure.status === 401) router.replace("/login");
        else setError(errorText(failure, t.error));
      });
    return () => controller.abort();
  }, [attempt, router, t.error]);

  return { profileId, error, retry: () => setAttempt(current => current + 1) };
}
