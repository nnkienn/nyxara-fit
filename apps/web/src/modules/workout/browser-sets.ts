import { useEffect, useState } from "react";
import { apiData, FitApiError } from "@nyxara-fit/shared";
import { browserApi } from "@/client/api";
import { queuedKeys, syncSets, type Pending, type SetStorage } from "./set-queue";

export const browserSets: SetStorage = {
  keys: () => Object.keys(localStorage),
  get: key => localStorage.getItem(key),
  set: (key, value) => localStorage.setItem(key, value),
  remove: key => localStorage.removeItem(key),
};

// nnkienn: kiểm tra cookie hiện hành trước khi phát lại ở Tập luyện hoặc Hôm nay
export function useBrowserSets(refresh: () => void, onError: (failure: unknown) => void, profile?: string) {
  const [pending, setPending] = useState<Pending>();
  useEffect(() => {
    let active = true;
    // nnkienn: chỉ tải lại giao diện sau khi đã gửi xong các lượt chờ
    async function retry() {
      try {
        if (!queuedKeys(browserSets, profile).length) {
          if (pending && active) { setPending(undefined); refresh(); }
          return;
        }
        const me = apiData(await browserApi.GET("/profiles/me"));
        if (profile && me.id !== profile) throw new FitApiError(401);
        if (!active || !queuedKeys(browserSets, me.id).length) return;
        const status = await syncSets(browserApi, browserSets, me.id);
        if (active) {
          setPending(status);
          if (!status) refresh();
        }
      } catch (failure) {
        if (active && failure instanceof TypeError) setPending("waiting");
        else if (active) onError(failure);
      }
    }
    void retry();
    window.addEventListener("online", retry);
    window.addEventListener("pageshow", retry);
    window.addEventListener("focus", retry);
    const timer = pending === "waiting" ? setInterval(retry, 30000) : undefined;
    return () => {
      active = false;
      window.removeEventListener("online", retry);
      window.removeEventListener("pageshow", retry);
      window.removeEventListener("focus", retry);
      clearInterval(timer);
    };
  }, [profile, pending, refresh, onError]);
  return { pending, setPending };
}
