import * as SecureStore from "expo-secure-store";
import { apiData, createFitApi, FitApiError, standard as t, type components } from "@nyxara-fit/shared";

type Credentials = components["schemas"]["Credentials"];
type SessionResponse = components["schemas"]["SessionResponse"];
type Session = { [Key in keyof SessionResponse]-?: NonNullable<SessionResponse[Key]> };

const key = "nyxara-fit.auth";
const mobileHeaders = { "X-Client": "mobile" };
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
const bare = createFitApi(apiUrl ?? "");
let current: Session | null | undefined;
let read: Promise<Session | null> | undefined;
let rotating: Promise<Session | null> | undefined;

// nnkienn: kiểm tra API native trả cả hai token và định danh hồ sơ
function isSession(value: unknown): value is Session {
  return !!value && typeof value === "object" &&
    "access_token" in value && typeof value.access_token === "string" &&
    "refresh_token" in value && typeof value.refresh_token === "string" &&
    "profile_id" in value && typeof value.profile_id === "string";
}

// nnkienn: chỉ lưu token vào bộ nhớ an toàn của thiết bị
async function saveSession(value: Session | null) {
  if (value) {
    await SecureStore.setItemAsync(key, JSON.stringify(value), {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  } else {
    await SecureStore.deleteItemAsync(key);
  }
  current = value;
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
    const result = await bare.POST("/auth/refresh", {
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
async function transport(request: Request): Promise<Response> {
  if (!apiUrl) throw new Error(t.apiMissing);
  const session = await storedSession();
  const headers = new Headers(request.headers);
  headers.set("X-Client", "mobile");
  if (session) headers.set("Authorization", `Bearer ${session.access_token}`);
  const retry = session ? request.clone() : undefined;
  const response = await fetch(new Request(request, { headers }));
  if (!retry || !session || response.status !== 401) return response;
  const latest = await storedSession();
  const renewed = latest?.access_token !== session.access_token ? latest : await rotate(session);
  if (!renewed) return response;
  headers.set("Authorization", `Bearer ${renewed.access_token}`);
  return fetch(new Request(retry, { headers }));
}

export const nativeApi = createFitApi(apiUrl ?? "", transport);

// nnkienn: đăng nhập bằng hợp đồng native để nhận token vào SecureStore
export async function login(body: Credentials) {
  if (!apiUrl) throw new Error(t.apiMissing);
  const session = apiData(await bare.POST("/auth/login", { body, headers: mobileHeaders }));
  if (!isSession(session)) throw new FitApiError(502, t.error);
  await saveSession(session);
}

// nnkienn: thu hồi phiên ở backend trước khi xóa token khỏi thiết bị
export async function logout() {
  const result = await nativeApi.POST("/auth/logout");
  if (result.response.status !== 401) apiData(result);
  await saveSession(null);
}

// nnkienn: lấy lỗi nghiệp vụ tiếng Việt hoặc trạng thái hết phiên
export function nativeError(error: unknown) {
  if (error instanceof FitApiError && error.status === 401) return t.sessionExpired;
  return error instanceof FitApiError && error.message ? error.message : t.error;
}
