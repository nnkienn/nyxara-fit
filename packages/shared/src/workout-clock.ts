// nnkienn: đếm thời gian nghỉ từ lúc API lưu hiệp, kể cả khi mở lại màn hình
export function formatRestTime(startedAt: string, now: number): string {
  const seconds = Math.max(0, Math.floor((now - Date.parse(startedAt)) / 1000));
  const minutes = Math.floor(seconds / 60).toString().padStart(2, "0");
  return minutes + ":" + (seconds % 60).toString().padStart(2, "0");
}
