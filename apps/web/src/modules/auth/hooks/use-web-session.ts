"use client";

import { useEffect, useState } from "react";
import { apiData, type components } from "@nyxara-fit/shared";
import { browserApi } from "@/client/api";

type SessionEntry = components["schemas"]["SessionEntry"];

// nnkienn: đọc phiên khi mở trang, quay lại từ lịch sử hoặc chuyển từ tab khác
export function useWebSession() {
  const [result, setResult] = useState<{ entry: SessionEntry | null; failed?: true }>();

  useEffect(() => {
    let active = true;
    let pending = false;

    // nnkienn: gộp lần kiểm tra khi trình duyệt phát nhiều sự kiện cùng lúc
    async function sync() {
      if (pending) return;
      pending = true;
      try {
        const session = await browserApi.GET("/auth/session");
        const entry = session.response.status === 401 ? null : apiData(session);
        if (active) setResult({ entry });
      } catch {
        if (active) setResult({ entry: null, failed: true });
      } finally {
        pending = false;
      }
    }

    // nnkienn: đọc lại cookie sau khi trình duyệt khôi phục trang từ bộ nhớ đệm
    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted) void sync();
    }

    void sync();
    window.addEventListener("focus", sync);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      active = false;
      window.removeEventListener("focus", sync);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);

  return result;
}
