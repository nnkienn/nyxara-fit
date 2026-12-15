"use client";

import { flushPendingDisable } from "@/modules/notifications/services/browser-push";
import { useEffect } from "react";

// nnkienn: tải lại tab đang giữ tài nguyên cũ sau khi worker dev dọn xong cache
export function RegisterWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const { serviceWorker } = navigator;
    if (process.env.NODE_ENV === "production") {
      void serviceWorker.register("/sw.js").catch(() => console.warn("PWA registration failed"));
      // nnkienn: gửi lại yêu cầu tắt sau khi có mạng, cả khi đã đóng trang cài đặt
      const retry = () => void flushPendingDisable().catch(() => console.warn("Reminder sync pending"));
      retry();
      window.addEventListener("online", retry);
      return () => window.removeEventListener("online", retry);
    }
    const workerUrl = new URL("/sw.js", window.location.origin).href;
    if (serviceWorker.controller?.scriptURL !== workerUrl) return;

    // nnkienn: chỉ phản hồi thông báo dọn cache từ worker của Fit
    function reloadAfterRetirement(event: MessageEvent) {
      if (event.data === "nyxara-fit-dev-worker-retired" && event.source instanceof ServiceWorker &&
          event.source.scriptURL === workerUrl) window.location.reload();
    }

    serviceWorker.addEventListener("message", reloadAfterRetirement);
    void serviceWorker.register("/sw.js", { updateViaCache: "none" })
      .catch(error => console.warn("Không cập nhật được worker PWA trong chế độ phát triển.", error));
    return () => serviceWorker.removeEventListener("message", reloadAfterRetirement);
  }, []);
  return null;
}
