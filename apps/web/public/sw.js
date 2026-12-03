const CACHE_NAME = "nyxara-fit-static-v1";

// nnkienn: chỉ cache trang offline công khai và tài nguyên của bản build
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(["/offline", "/icon-192.png"])));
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
    event.respondWith(fetch(event.request).catch(async () =>
      (await caches.match("/offline")) ?? Response.error()));
  } else if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(event.request);
      if (cached) return cached;
      const response = await fetch(event.request);
      if (response.ok) await cache.put(event.request, response.clone());
      return response;
    }));
  }
});
