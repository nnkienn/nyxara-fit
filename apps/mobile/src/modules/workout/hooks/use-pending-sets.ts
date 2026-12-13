import { useNetworkState } from "expo-network";
import Storage from "expo-sqlite/kv-store";
import { useCallback, useState } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";
import { nativeApiForProfile, storedSession } from "@/client/api";
import { queuedKeys, syncSets, type Pending, type SetStorage } from "../../../../../web/src/modules/workout/set-queue";

export const mobileSets: SetStorage = {
  keys: () => Storage.getAllKeysSync(),
  get: key => Storage.getItemSync(key),
  set: (key, value) => Storage.setItemSync(key, value),
  remove: key => Storage.removeItemSync(key),
};

// nnkienn: giống hàng đợi bữa ăn, thử lại khi có mạng, mở màn hoặc quay lại Expo
export function usePendingSets(profile: string | undefined, refresh: () => void, onError: (error: unknown) => void) {
  const { isConnected, isInternetReachable } = useNetworkState();
  const online = isConnected !== false && isInternetReachable !== false;
  const [pending, setPending] = useState<Pending>();
  useFocusEffect(useCallback(() => {
    if (!profile) return;
    let active = true;
    // nnkienn: kiểm tra phiên cả trước và sau khi đồng bộ
    async function retry() {
      if (!profile || AppState.currentState !== "active") return;
      try {
        if (!queuedKeys(mobileSets, profile).length) {
          if (pending && active) { setPending(undefined); refresh(); }
          return;
        }
        if (!online) { setPending("waiting"); return; }
        const status = await syncSets(nativeApiForProfile(profile), mobileSets, profile);
        if ((await storedSession())?.profile_id !== profile || !active) return;
        setPending(status);
        if (!status) refresh();
      } catch (error) {
        if (active) onError(error);
      }
    }
    void retry();
    const listener = AppState.addEventListener("change", state => { if (state === "active") void retry(); });
    const timer = online && pending === "waiting" ? setInterval(retry, 30000) : undefined;
    return () => { active = false; clearInterval(timer); listener.remove(); };
  }, [profile, online, pending, refresh, onError]));
  return { pending, setPending };
}
