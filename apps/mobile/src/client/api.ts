import { forgetReminders } from "@/modules/notifications/services/device";
import { fetch as expoFetch } from "expo/fetch";
import * as SecureStore from "expo-secure-store";
import { apiData, createFitApi, FitApiError, standard as t, type components, type InterfaceCopy } from "@nyxara-fit/shared";

type SessionResponse = components["schemas"]["SessionResponse"];
type StoredTokens = Pick<SessionResponse, "profile_id" | "access_token" | "refresh_token">;
type Session = { [Key in keyof StoredTokens]-?: NonNullable<StoredTokens[Key]> } &
  Pick<SessionResponse, "managed_profile">;

const key = "nyxara-fit.auth";
export const mobileHeaders = { "X-Client": "mobile" };
// nnkienn: không gửi thông tin phiên tới API qua kết nối thiếu HTTPS
function configuredUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash) {
      return url.href.replace(/\/$/, "");
    }
  } catch {
    return undefined;
  }
}

export const apiUrl = configuredUrl(process.env.EXPO_PUBLIC_API_URL);
export const publicApi = createFitApi(apiUrl ?? "");
let current: Session | null | undefined;
let read: Promise<Session | null> | undefined;
let rotating: Promise<Session | null> | undefined;
const sessionClearListeners = new Set<() => void>();

// nnkienn: đăng ký nghe khi đổi hồ sơ, đăng xuất hoặc rút đồng ý để xoá trạng thái chat trên UI
export function onSessionClear(listener: () => void) {
  sessionClearListeners.add(listener);
  return () => { sessionClearListeners.delete(listener); };
}

// nnkienn: kích hoạt xoá trạng thái phiên trên UI (vd. khi rút đồng ý xử lý dữ liệu hoặc AI)
export function clearSessionUiState() {
  for (const listener of sessionClearListeners) listener();
}

// nnkienn: kiểm tra API native trả cả hai token và định danh hồ sơ
export function isSession(value: unknown): value is Session {
  return !!value && typeof value === "object" &&
    "access_token" in value && typeof value.access_token === "string" &&
    "refresh_token" in value && typeof value.refresh_token === "string" &&
    "profile_id" in value && typeof value.profile_id === "string";
}

// nnkienn: chỉ lưu token vào bộ nhớ an toàn của thiết bị
export async function saveSession(value: Session | null) {
  if (value) {
    await SecureStore.setItemAsync(key, JSON.stringify(value), {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  } else {
    await SecureStore.deleteItemAsync(key);
  }
  const clear = !value || (current && current.profile_id !== value.profile_id);
  current = value;
  if (clear) {
    clearSessionUiState();
    await forgetReminders().catch(() => console.warn("reminder_cleanup_failed"));
  }
}

// nnkienn: tải token đã mã hóa từ SecureStore khi khởi động
export function storedSession(): Promise<Session | null> {
  if (current !== undefined) return Promise.resolve(current);
  read ??= SecureStore.getItemAsync(key).then(async (value) => {
    if (value) {
      let decoded: unknown;
      try { decoded = JSON.parse(value); } catch { decoded = null; }
      if (isSession(decoded)) return current = decoded;
      await saveSession(null);
    }
    return current = null;
  }).finally(() => { read = undefined; });
  return read;
}

// nnkienn: lưu cả cặp mới một lần và giữ phiên nếu lỗi mạng tạm thời
function rotate(previous: Session) {
  rotating ??= (async () => {
    const result = await publicApi.POST("/auth/refresh", {
      headers: mobileHeaders, body: { refresh_token: previous.refresh_token },
    });
    if (result.response.status === 401) {
      await saveSession(null);
      return null;
    }
    const next = apiData(result);
    if (!isSession(next)) throw new FitApiError(502, t.error);
    await saveSession(next);
    return next;
  })().finally(() => { rotating = undefined; });
  return rotating;
}

// nnkienn: đính kèm token phiên và thử lại một lần sau khi xoay vòng
async function transport(request: Request, profileId?: string): Promise<Response> {
  if (!apiUrl) throw new Error(t.apiMissing);
  const session = await storedSession();
  if (profileId && session?.profile_id !== profileId) throw new FitApiError(401, t.sessionExpired);
  const headers = new Headers(request.headers);
  headers.set("X-Client", "mobile");
  if (session) headers.set("Authorization", `Bearer ${session.access_token}`);
  const retry = session ? request.clone() : undefined;
  let response = await fetchAuthenticated(new Request(request, { headers }));
  if (retry && session && response.status === 401) {
    const latest = await storedSession();
    const renewed = latest?.access_token !== session.access_token ? latest : await rotate(session);
    if (!renewed || (profileId && renewed.profile_id !== profileId)) return response;
    headers.set("Authorization", `Bearer ${renewed.access_token}`);
    response = await fetchAuthenticated(new Request(retry, { headers }));
  }
  if (response.ok) {
    if (response.headers.get("X-Reminders-Clear") === "1") {
      await forgetReminders().catch(() => console.warn("reminder_cleanup_failed"));
    } else if (response.headers.get("X-Reminders-Refresh") === "1") {
      void import("@/modules/notifications/services/sync").then(module => module.refreshReminders());
    }
  }
  return response;
}

// nnkienn: Expo Go dùng fetch có ReadableStream cho chat, giữ cùng đường xác thực
async function fetchAuthenticated(request: Request): Promise<Response> {
  if (request.headers.get("Accept") === "application/x-ndjson") {
    return expoFetch(request.url, {
      method: request.method, headers: request.headers, body: await request.text(), signal: request.signal,
    });
  }
  return fetch(request);
}

export const nativeApi = createFitApi(apiUrl ?? "", transport);

// nnkienn: ràng buộc bản ghi chờ đồng bộ với đúng hồ sơ tạo bữa
export function nativeApiForProfile(profileId: string) {
  return createFitApi(apiUrl ?? "", request => transport(request, profileId));
}

// nnkienn: lấy lỗi nghiệp vụ tiếng Việt hoặc trạng thái hết phiên
export function nativeError(error: unknown, copy: Pick<InterfaceCopy, "sessionExpired" | "error">) {
  if (error instanceof FitApiError && error.status === 401) return copy.sessionExpired;
  return error instanceof FitApiError && error.message ? error.message : copy.error;
}
