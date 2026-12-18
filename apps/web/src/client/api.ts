import { apiData, createFitApi, FitApiError } from "@nyxara-fit/shared";

const bare = createFitApi("/api");
const sessionLock = "nyxara-fit-session";
let refresh: Promise<boolean> | undefined;

// nnkienn: lấy mã CSRF khớp với cookie hiện tại của trình duyệt
async function csrfToken() {
  return apiData(await bare.GET("/auth/csrf", { cache: "no-store" })).csrf_token;
}

// nnkienn: kiểm lại phiên trong khóa chung trước khi xoay refresh token giữa các tab
function renewSession() {
  refresh ??= Promise.resolve(navigator.locks.request(sessionLock, async () => {
    const session = await bare.GET("/auth/session", { cache: "no-store" });
    if (session.response.status !== 401) {
      apiData(session);
      return true;
    }
    const token = await csrfToken();
    const result = await bare.POST("/auth/refresh", { headers: { "X-CSRF-Token": token } });
    if (result.response.status === 401) return false;
    apiData(result);
    return true;
  })).finally(() => { refresh = undefined; });
  return refresh;
}

// nnkienn: gửi CSRF, Accept-Language theo ngôn ngữ giao diện và thử phiên mới khi tài nguyên bảo vệ trả 401
async function transport(request: Request): Promise<Response> {
  const headers = new Headers(request.headers);
  if (!headers.has("Accept-Language") && typeof document !== "undefined" && document.documentElement.lang) {
    headers.set("Accept-Language", document.documentElement.lang);
  }
  if (!["GET", "HEAD", "OPTIONS"].includes(request.method)) {
    headers.set("X-CSRF-Token", await navigator.locks.request(sessionLock, csrfToken));
  }
  const path = new URL(request.url).pathname;
  const secured = !path.startsWith("/api/auth/") ||
    path === "/api/auth/session" || path === "/api/auth/logout" || path === "/api/auth/change-password" ||
    path === "/api/auth/delete-account" ||
    path === "/api/auth/2fa" || path.startsWith("/api/auth/2fa/") ||
    path === "/api/auth/events" || path.startsWith("/api/auth/change-email") ||
    path === "/api/auth/methods" ||
    (path.startsWith("/api/auth/oauth/") && ["/link", "/delete", "/withdraw", "/complete-link", "/complete-delete"].some(
      (suffix) => path.endsWith(suffix),
    )) ||
    path.startsWith("/api/auth/managed-profiles") ||
    path === "/api/auth/sessions" || path.startsWith("/api/auth/sessions/");
  const outgoing = new Request(request, { headers, cache: "no-store" });
  const retry = secured ? outgoing.clone() : undefined;
  let response = await fetch(outgoing);
  if (response.status === 401 && retry && await renewSession()) response = await fetch(retry);
  if (response.ok && response.headers.get("X-Reminders-Clear") === "1") {
    await import("@/modules/notifications/services/browser-push")
      .then(module => module.clearBrowserPush(true)).catch(() => console.warn("Browser reminder cleanup failed"));
  }
  return response;
}

export const browserApi = createFitApi("/api", transport);

// nnkienn: ưu tiên thông báo nghiệp vụ từ backend, ẩn chuỗi HTTP thô như "Not Found"
export function errorText(error: unknown, fallback: string, offline?: string) {
  if (offline && !navigator.onLine) return offline;
  if (error instanceof FitApiError && error.message) {
    const rawHttp = (error.status === 404 && error.message === "Not Found")
      || (error.status >= 500 && error.message === "Internal Server Error");
    if (!rawHttp) return error.message;
  }
  return fallback;
}
