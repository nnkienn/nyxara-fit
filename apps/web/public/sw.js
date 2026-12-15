const CACHE_NAME = "nyxara-fit-static-v4";

// nnkienn: một thông báo hiển thị cho mỗi lượt, không để tên hồ sơ trên màn hình khóa
self.addEventListener("push", (event) => {
  if (!event.data) return;
  const { title, body, id } = event.data.json();
  event.waitUntil(self.registration.showNotification(title, {
    body, icon: "/icon-192.png", tag: "fit-workout", data: { id }, renotify: false,
  }));
});

// nnkienn: dùng lại tab cùng nguồn như Newway, chỉ mở đích do API xác nhận
async function openReminder(id) {
  let path = "/app";
  if (typeof id === "string") {
    try {
      const result = await fetch("/api/me/notification-preferences?opened=" + encodeURIComponent(id),
        { credentials: "same-origin", cache: "no-store" });
      // Trình duyệt có thể làm mới phiên qua khóa chung giữa các tab của Fit.
      if (result.status === 401) path = "/app#reminder=" + encodeURIComponent(id);
      if (result.ok && (await result.json()).destination === "workout") path = "/app/workout";
    } catch {
      // Máy đang ngoại tuyến vẫn mở được trang hướng dẫn kết nối.
      path = "/offline";
    }
  }
  const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const tab = clients.find(item => {
    const url = new URL(item.url);
    return url.origin === self.location.origin && url.pathname.replace(/^\/en\//, "/") === path;
  });
  return tab ? tab.focus() : self.clients.openWindow(path);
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
