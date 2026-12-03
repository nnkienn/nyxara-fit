"use client";

import { useEffect } from "react";

// nnkienn: bật PWA ở bản build, tránh service worker giữ mã dev cũ
export function RegisterWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
  }, []);
  return null;
}
