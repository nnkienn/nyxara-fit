import { apiData, createFitApi, FitApiError } from "@nyxara-fit/shared";

const bare = createFitApi("/api");
let csrf: Promise<string> | undefined;
let refresh: Promise<boolean> | undefined;

// nnkienn: mã CSRF giữ trong bộ nhớ, cookie phiên do server quản lý
function csrfToken() {
  csrf ??= bare.GET("/auth/csrf").then((result) => apiData(result).csrf_token).catch((error: unknown) => {
    csrf = undefined;
    throw error;
  });
  return csrf;
}

// nnkienn: chỉ xoay cookie một lần giữa các request đồng thời
function renewSession() {
  refresh ??= csrfToken()
    .then((token) => bare.POST("/auth/refresh", { headers: { "X-CSRF-Token": token } }))
    .then((result) => result.response.ok)
    .finally(() => { refresh = undefined; });
  return refresh;
}

// nnkienn: gửi CSRF và thử phiên mới khi tài nguyên được bảo vệ trả 401
async function transport(request: Request): Promise<Response> {
  const headers = new Headers(request.headers);
  if (!["GET", "HEAD", "OPTIONS"].includes(request.method)) {
    headers.set("X-CSRF-Token", await csrfToken());
  }
  const path = new URL(request.url).pathname;
  const secured = !path.startsWith("/api/auth/") || path === "/api/auth/logout";
  const outgoing = new Request(request, { headers, cache: "no-store" });
  const retry = secured ? outgoing.clone() : undefined;
  const response = await fetch(outgoing);
  if (response.status === 401 && retry && await renewSession()) return fetch(retry);
  return response;
}

export const browserApi = createFitApi("/api", transport);

// nnkienn: ưu tiên thông báo tiếng Việt do backend trả
export function errorText(error: unknown, fallback: string) {
  return error instanceof FitApiError && error.message ? error.message : fallback;
}
