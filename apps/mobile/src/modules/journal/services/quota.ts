import { FitApiError } from "@nyxara-fit/shared";

// nnkienn: phân biệt trần ngày và lỗi gửi quá nhanh
export function quotaExceeded(error: unknown) {
  const body = error instanceof FitApiError ? error.body : error;
  return !!body && typeof body === "object" && "code" in body && body.code === "ai_quota_exceeded";
}
