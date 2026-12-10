import { randomUUID } from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { apiData, FitApiError, standard as t, type components } from "@nyxara-fit/shared";
import { apiUrl, isSession, mobileHeaders, nativeApi, publicApi, saveSession, storedSession } from "@/client/api";
import { clearOfflineProfile } from "@/modules/journal/services/offline-store";

type Credentials = components["schemas"]["Credentials"];
type SessionResponse = components["schemas"]["SessionResponse"];
type LoginResult = SessionResponse | components["schemas"]["MfaLogin"];

const deviceKey = "nyxara-fit.device";
let deviceRead: Promise<string> | undefined;

// nnkienn: ổn định dấu thiết bị bằng UUID ngẫu nhiên và giữ nó trong SecureStore
export async function loginHeaders() {
  deviceRead ??= SecureStore.getItemAsync(deviceKey).then(async (existing) => {
    if (existing) return existing;
    const generated = randomUUID();
    await SecureStore.setItemAsync(deviceKey, generated);
    return generated;
  }).catch((error: unknown) => {
    deviceRead = undefined;
    throw error;
  });
  return { ...mobileHeaders, "X-Fit-Device": await deviceRead };
}

// nnkienn: đăng nhập bằng hợp đồng native để nhận token vào SecureStore
export async function login(body: Credentials) {
  if (!apiUrl) throw new Error(t.apiMissing);
  return acceptLogin(apiData(await publicApi.POST("/auth/login", { body, headers: await loginHeaders() })));
}

// nnkienn: giữ chung kết quả đăng nhập mật khẩu và OAuth, xử lý 2FA trước khi lưu token
export async function acceptLogin(session: LoginResult) {
  if ("mfa_challenge" in session) return session.mfa_challenge;
  if (session.mfa_enrollment_required) throw new FitApiError(403, t.security.twoFactorOnWeb);
  if (!isSession(session)) throw new FitApiError(502, t.error);
  await saveSession(session);
}

// nnkienn: lưu cặp token native sau khi hoàn tất bước xác thực thứ hai
export async function confirmMfa(challenge: string, code: string) {
  if (!apiUrl) throw new Error(t.apiMissing);
  const session = apiData(await publicApi.POST("/auth/login/mfa", {
    body: { challenge, code }, headers: await loginHeaders(),
  }));
  if (!isSession(session)) throw new FitApiError(502, t.error);
  await saveSession(session);
}

// nnkienn: lưu phiên 180 ngày do máy chủ cấp cho hồ sơ ghép qua QR hoặc mã ngắn
export async function loginManaged(code: string) {
  if (!apiUrl) throw new Error(t.apiMissing);
  const session = apiData(await publicApi.POST("/auth/managed-login", {
    body: { code }, headers: await loginHeaders(),
  }));
  if (!isSession(session)) throw new FitApiError(502, t.error);
  await saveSession(session);
}

// nnkienn: thu hồi phiên ở backend trước khi xóa token khỏi thiết bị
export async function logout() {
  const result = await nativeApi.POST("/auth/logout");
  if (result.response.status !== 401) apiData(result);
  await saveSession(null);
}

// nnkienn: xóa tài khoản qua API rồi xóa cặp token cục bộ
export async function deleteAccount(password: string, code?: string) {
  apiData(await nativeApi.POST("/auth/delete-account", { body: { password, code } }));
  await clearDeletedAccount();
}

// nnkienn: xóa toàn bộ dấu đăng nhập trên máy sau khi backend đã xóa tài khoản
export async function clearDeletedAccount() {
  const profile = (await storedSession())?.profile_id;
  await saveSession(null);
  if (profile) await clearOfflineProfile(profile);
  await SecureStore.deleteItemAsync(deviceKey);
  deviceRead = undefined;
}
