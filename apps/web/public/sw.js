const CACHE_NAME = "nyxara-fit-static-v6";

// nnkienn: luôn gọi showNotification theo đúng quy định userVisibleOnly của Chrome và Safari
self.addEventListener("push", (event) => {
  let title = "Nyxara Fit";
  let body = "Đến giờ tập rồi";
  let id;
  let kind = "workout";
  try {
    if (event.data) {
      const payload = event.data.json();
      if (typeof payload?.title === "string" && payload.title) title = payload.title;
      if (typeof payload?.body === "string" && payload.body) body = payload.body;
      if (typeof payload?.id === "string" && payload.id) id = payload.id;
      if (payload?.kind === "daily_checkin") kind = "daily_checkin";
    }
  } catch {
    // Giữ câu mặc định để không vi phạm yêu cầu userVisibleOnly khi payload lỗi.
  }
  const tag = kind === "daily_checkin" ? "fit-daily-checkin" : "fit-workout";
  event.waitUntil(self.registration.showNotification(title, {
    body, icon: "/icon-192.png", badge: "/icon-192.png", tag, data: id ? { id } : {}, renotify: false,
  }));
});

// nnkienn: dùng lại tab cùng nguồn như Newway, chỉ mở đích và ngôn ngữ do API xác nhận
async function openReminder(id) {
  let path = "/app";
  let prefix = "";
  if (typeof id === "string") {
    try {
      const result = await fetch("/api/me/notification-preferences?opened=" + encodeURIComponent(id),
        { credentials: "same-origin", cache: "no-store" });
      // Trình duyệt có thể làm mới phiên qua khóa chung giữa các tab của Fit.
      if (result.status === 401) {
        path = "/app#reminder=" + encodeURIComponent(id);
      } else if (result.ok) {
        const view = await result.json();
        if (view.destination === "workout") path = "/app/workout";
        else if (view.destination === "journal_meal") path = "/app/journal#meal-entry";
        else if (view.destination === "journal_water") path = "/app/journal#water-entry";
        if (view.options?.locale === "en") prefix = "/en";
      }
    } catch {
      // Máy đang ngoại tuyến vẫn mở được trang hướng dẫn kết nối.
      path = "/offline";
    }
  }
  const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const tab = clients.find(item => {
    const url = new URL(item.url);
    return url.origin === self.location.origin && (url.pathname.replace(/^\/en\//, "/") + url.hash) === path;
  });
  return tab ? tab.focus() : self.clients.openWindow(prefix + path);
}

// nnkienn: giữ worker sống đến khi hoàn tất xác minh và điều hướng
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(openReminder(event.notification.data?.id));
});

// nnkienn: chỉ cache trang offline công khai và tài nguyên của bản build
self.addEventListener("install", (event) => {
  const offlinePages = [
    new Request("/offline", { credentials: "omit", headers: { "Accept-Language": "vi" } }),
    new Request("/en/offline", { credentials: "omit" }),
  ];
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll([...offlinePages, "/icon-192.png"])));
});

// nnkienn: dọn cache PWA thuộc các phiên bản cũ của app
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((key) => key.startsWith("nyxara-fit-static-") && key !== CACHE_NAME)
      .map((key) => caches.delete(key)),
  )));
});

// nnkienn: dữ liệu API riêng tư luôn đi qua mạng
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (event.request.mode === "navigate") {
    const offline = /^\/en(?:\/|$)/.test(url.pathname) ? "/en/offline" : "/offline";
    event.respondWith(fetch(event.request).catch(async () =>
      (await caches.match(offline)) ?? Response.error()));
  } else if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(event.request);
      if (cached) return cached;
      const response = await fetch(event.request);
      if (response.ok && /\bimmutable\b/i.test(response.headers.get("Cache-Control") ?? "")) {
        await cache.put(event.request, response.clone());
      }
      return response;
    }));
  }
});
