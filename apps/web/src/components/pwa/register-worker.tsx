"use client";

import { useEffect } from "react";

// nnkienn: gỡ service worker của Fit khi chuyển cùng origin từ production sang dev
export function RegisterWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV === "production") {
      void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    } else {
      void navigator.serviceWorker.getRegistration("/").then(registration => {
        const worker = registration?.active ?? registration?.waiting ?? registration?.installing;
        if (worker && new URL(worker.scriptURL).pathname === "/sw.js") return registration?.unregister();
      }).catch(() => undefined);
    }
  }, []);
  return null;
}
