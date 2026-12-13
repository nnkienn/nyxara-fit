import { quotaExceeded } from "@/modules/journal/services/quota";
import { apiData, FitApiError, mealWarnings, type components } from "@nyxara-fit/shared";
import type { File } from "expo-file-system";
import { nativeApiForProfile, storedSession } from "@/client/api";
import { deletePhoto, photoFile, prunePhotos, putQueue, readQueue, removeQueue, type QueueEntry } from "./offline-store";

const syncing = new Map<string, Promise<boolean>>();
const photoRetry = new Map<string, { until: number; daily: boolean }>();

// nnkienn: chỉ báo hết lượt khi ảnh trong hàng đợi bị chặn theo ngày
export function queuedPhotoLimit(profile: string) {
  const retry = photoRetry.get(profile);
  return retry?.daily && retry.until > Date.now() ? retry.until : undefined;
}

// nnkienn: mở lại hàng đợi khi máy chủ báo đã có lượt ảnh, giữ khóa chống spam
export function resumeQueuedPhotos(profile: string) {
  return !!queuedPhotoLimit(profile) && photoRetry.delete(profile);
}

// nnkienn: cùng đường gửi ảnh cho camera đang mở và hàng đợi mất mạng
export async function sendMealPhoto(profile: string, file: File, query: Pick<components["schemas"]["MealSelectionInput"], "day" | "meal_type">) {
  const bytes = await file.bytes();
  return nativeApiForProfile(profile).POST("/meals/log/photo", {
    params: { query }, headers: { "Content-Type": "image/webp" }, body: "", bodySerializer: () => bytes,
  });
}

// nnkienn: nhận diện ảnh một lần khi có mạng, lưu bản xem trước rồi xóa tệp
async function syncPhoto(profile: string, entry: QueueEntry, data: Extract<QueueEntry["data"], { kind: "photo" }>) {
  if ((photoRetry.get(profile)?.until ?? 0) > Date.now()) return false;
  const file = photoFile(data.file);
  const result = await sendMealPhoto(profile, file, data.query);
  if (result.response.status === 401) throw new FitApiError(401);
  if (result.response.status === 429) {
    const delay = Number(result.response.headers.get("Retry-After")) || 60;
    photoRetry.set(profile, { until: Date.now() + delay * 1000, daily: quotaExceeded(result.error) });
    return false;
  }
  if ((await storedSession())?.profile_id !== profile) return false;
  const next = result.response.ok ? { kind: "review" as const, result: apiData(result) } : { kind: "photoError" as const };
  await putQueue(profile, { ...entry, data: next });
  deletePhoto(file);
  return true;
}

// nnkienn: gửi lần lượt, giữ UUID khi phản hồi mất giữa chừng và dừng khi phiên đổi
export function syncNutrition(profile: string) {
  const active = syncing.get(profile);
  if (active) return active;
  const job = (async () => {
    let updated = false;
    let photoAvailable = true;
    await prunePhotos(profile);
    for (const entry of await readQueue(profile)) {
      if ((await storedSession())?.profile_id !== profile) break;
      const { data } = entry;
      if (entry.blocked || entry.warnings?.length) continue;
      try {
        const api = nativeApiForProfile(profile);
        if (data.kind === "meal") {
          apiData(await api.POST("/meals/log/selection", { body: data.body }));
        } else if (data.kind === "repeat") {
          const draft = apiData(await api.POST("/meals/{meal_id}/repeat", {
            params: { path: { meal_id: data.meal.id } }, body: data.body,
          }));
          apiData(await api.PUT("/meals/{meal_id}/confirmation", { params: { path: { meal_id: draft.id }, query: { confirm_unusual: data.body.confirm_unusual } } }));
        } else if (data.kind === "photo") {
          if (photoAvailable) {
            photoAvailable = await syncPhoto(profile, entry, data);
            updated ||= photoAvailable;
          }
          continue;
        } else continue;
        if ((await storedSession())?.profile_id !== profile) break;
        await removeQueue(profile, entry);
        updated = true;
      } catch (failure) {
        if (!(failure instanceof FitApiError) || failure.status === 401 || failure.status === 429 || failure.status >= 500) break;
        if ((await storedSession())?.profile_id !== profile) break;
        const warnings = mealWarnings(failure);
        await putQueue(profile, warnings.length ? { ...entry, warnings } : { ...entry, blocked: true });
      }
    }
    return updated;
  })().finally(() => syncing.delete(profile));
  syncing.set(profile, job);
  return job;
}
