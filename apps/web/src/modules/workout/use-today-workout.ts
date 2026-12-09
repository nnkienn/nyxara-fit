import { useEffect, useState } from "react";
import { apiData, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { useFitCopy } from "@/i18n/copy";

// nnkienn: đọc trạng thái hôm nay từ cùng API trong hai chế độ của Hôm nay
export function useTodayWorkout(attempt: number, revision?: number) {
  const { t } = useFitCopy();
  const [today, setToday] = useState<components["schemas"]["TodayWorkout"]>();
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setError("");
    void browserApi.GET("/workouts/today", { params: { query: { preview: true } }, signal }).then(apiData).then(result => {
      if (!signal.aborted) setToday(result);
    }).catch((failure: unknown) => {
      if (!signal.aborted) setError(errorText(failure, t.dashboard.workoutLoadError, t.offline));
    });
    return () => controller.abort();
  }, [attempt, revision, t.dashboard.workoutLoadError, t.offline]);
  return { today, error };
}
