import { apiData, FitApiError, type createFitApi } from "./api/client";
import type { components } from "./api/generated";

type Step = components["schemas"]["WorkoutStepInput"];
type Api = ReturnType<typeof createFitApi>;
export type Pending = "waiting" | "conflict" | undefined;
export type SetStorage = {
  keys: () => string[];
  get: (key: string) => string | null;
  set: (key: string, value: string) => void;
  remove: (key: string) => void;
};

const prefix = "nyxara-fit:sets:";
const syncing = new Map<string, Promise<Pending>>();
let lastCreated = 0;

// nnkienn: mỗi lượt một khóa để hai tab không ghi đè, gửi theo thứ tự tạo
export function queuedKeys(store: SetStorage, profile?: string) {
  const start = profile ? prefix + profile + ":" : prefix;
  return store.keys().filter(key => key.startsWith(start)).sort();
}

// nnkienn: dọn dữ liệu tập trên máy khi rút đồng ý hoặc xoá đúng hồ sơ
export function clearLocalWorkout(store: SetStorage, profile: string) {
  for (const key of queuedKeys(store, profile)) store.remove(key);
  store.remove(`fit-activity:${profile}:started_at`);
}

// nnkienn: tạo UUID trước lần gửi đầu, chỉ lưu khi lỗi đường truyền
export async function sendSet(api: Api, store: SetStorage, profile: string, step: Step, client_id: string) {
  const body = { ...step, client_id };
  try {
    return apiData(await api.POST("/workouts/today/actions", { body, params: { query: { preview: true } } }));
  } catch (failure) {
    if (!(failure instanceof TypeError)) throw failure;
    lastCreated = Math.max(Date.now(), lastCreated + 1);
    const key = [prefix + profile, lastCreated, body.plan_id, body.day, client_id].join(":");
    store.set(key, JSON.stringify(body));
  }
}

// nnkienn: một lần đồng bộ mỗi hồ sơ, chỉ xóa lượt đã được máy chủ xác nhận
export function syncSets(api: Api, store: SetStorage, profile: string) {
  const active = syncing.get(profile);
  if (active) return active;
  const job = (async (): Promise<Pending> => {
    for (const key of queuedKeys(store, profile)) {
      const raw = store.get(key);
      if (!raw) continue;
      const body: Step = JSON.parse(raw);
      if (body.action !== "record_set" || !body.client_id ||
        !key.endsWith(`:${body.plan_id}:${body.day}:${body.client_id}`)) return "conflict";
      try {
        const next = apiData(await api.POST("/workouts/today/actions", { body }));
        if (next.status === "stopped") return "conflict";
      } catch (failure) {
        if (failure instanceof TypeError || (failure instanceof FitApiError &&
          (failure.status === 429 || failure.status >= 500))) return "waiting";
        if (failure instanceof FitApiError && [409, 422].includes(failure.status)) return "conflict";
        throw failure;
      }
      store.remove(key);
    }
  })().finally(() => syncing.delete(profile));
  syncing.set(profile, job);
  return job;
}
