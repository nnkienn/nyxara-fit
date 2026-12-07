// nnkienn: thay worker production đang giữ cache ngay khi chạy Next.js dev
self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));

// nnkienn: chỉ xóa cache của Fit rồi giải phóng tab để trình duyệt lấy CSS và JS mới
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith("nyxara-fit-static-")).map(key => caches.delete(key)));
    await self.clients.claim();
    const tabs = await self.clients.matchAll({ type: "window" });
    await self.registration.unregister();
    for (const tab of tabs) tab.postMessage("nyxara-fit-dev-worker-retired");
  })());
});
