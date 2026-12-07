const CACHE_NAME = "nyxara-fit-static-v4";

// nnkienn: hiển thị nhắc do worker gửi và mở thẳng buổi hôm nay
self.addEventListener("push", (event) => {
  if (!event.data) return;
  const { title, body } = event.data.json();
  event.waitUntil(self.registration.showNotification(title, {
    body, icon: "/icon-192.png", tag: "fit-workout",
  }));
});

// nnkienn: chỉ mở đường dẫn buổi tập cùng origin từ nhắc tập
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow("/app/workout"));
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
