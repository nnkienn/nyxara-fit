import { useEffect, useState } from "react";
import { apiData, type components, type createFitApi } from "@nyxara-fit/shared";

type History = components["schemas"]["ExerciseHistory"];

// nnkienn: lấy dữ liệu khi mở, bỏ phản hồi của bài đã rời
export function useExerciseHistory(api: ReturnType<typeof createFitApi>, exercise_id: string) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<History>();
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const { signal } = controller;
    setError(false);
    setData(undefined);
    void api.GET("/exercises/{exercise_id}/history", { params: { path: { exercise_id } }, signal })
      .then(apiData).then(result => { if (!signal.aborted) setData(result); })
      .catch(() => { if (!signal.aborted) setError(true); });
    return () => controller.abort();
  }, [api, open, exercise_id]);

  const points = data?.points ?? [];
  const max = Math.max(1, ...points.map(point => point.value));
  const first = Date.parse(points[0]?.day ?? "");
  const span = Date.parse(points.at(-1)?.day ?? "") - first;
  const dots = points.map(point => ({
    x: span ? 10 + (Date.parse(point.day) - first) / span * 300 : 160,
    y: 110 - point.value / max * 100,
  }));
  return { open, setOpen, data, error, dots, line: dots.map(({ x, y }) => x + "," + y).join(" ") };
}

// nnkienn: đo theo mốc bắt đầu để quay lại ứng dụng vẫn hiện đúng số giây
export function useHoldTimer(active: boolean) {
  const [start, setStart] = useState<number>();
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!active) { setStart(undefined); setSeconds(0); return; }
    if (start == null) return;
    const interval = setInterval(() => setSeconds(Math.max(0, Math.floor((Date.now() - start) / 1000))), 250);
    return () => clearInterval(interval);
  }, [active, start]);

  // nnkienn: dừng và giữ số giây để người dùng xác nhận
  function toggle() {
    if (start == null) {
      setSeconds(0);
      setStart(Date.now());
      return;
    }
    const elapsed = Math.max(0, Math.floor((Date.now() - start) / 1000));
    setSeconds(elapsed);
    setStart(undefined);
    return elapsed;
  }
  return { running: start != null, seconds, toggle };
}
