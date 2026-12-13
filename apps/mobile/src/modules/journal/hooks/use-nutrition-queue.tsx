import { useNetworkState } from "expo-network";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { FitApiError } from "@nyxara-fit/shared";
import { storedSession } from "@/client/api";
import { cleanPhotoCache, clearOfflineProfile, prunePhotos, putQueue, readQueue, removeQueue, type QueueEntry } from "../services/offline-store";
import { syncNutrition } from "../services/nutrition-sync";

type QueueView = { profile?: string; entries: QueueEntry[]; revision: number };

const NutritionQueue = createContext<{
  state: QueueView; online: boolean; syncing: boolean; error: boolean;
  clearProfile: (profile: string) => Promise<void>;
  approve: (id: string) => Promise<void>; refresh: () => Promise<void>; enqueue: (entry: QueueEntry) => Promise<void>; discard: (entry: QueueEntry) => Promise<void>;
} | undefined>(undefined);

// nnkienn: đồng bộ khi có mạng hoặc trở lại app, kể cả khi chưa mở Nhật ký
export function NutritionQueueProvider({ children }: { children: ReactNode }) {
  const network = useNetworkState();
  const online = network.isConnected !== false && network.isInternetReachable !== false;
  const [state, setState] = useState<QueueView>({ entries: [], revision: 0 });
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState(false);
  const housekeeping = useRef<Promise<unknown>>(undefined);
  const running = useRef<Promise<void>>(undefined);
  const tail = useRef(Promise.resolve());

  // nnkienn: xếp nối thao tác SQLite và đồng bộ để thao tác hủy không đua với lần gửi
  const operate = useCallback(<T,>(work: () => Promise<T>) => {
    const task = tail.current.then(work);
    tail.current = task.then(() => undefined, () => undefined);
    return task;
  }, []);

  // nnkienn: chỉ một lần đồng bộ tại một thời điểm và chỉ hiển thị dữ liệu của phiên hiện hành
  const refresh = useCallback(async () => {
    if (running.current) return running.current;
    setSyncing(true);
    const job = operate(async () => {
      try {
        housekeeping.current ??= cleanPhotoCache();
        await housekeeping.current;
        const profile = (await storedSession())?.profile_id;
        if (!profile) { setState(current => ({ entries: [], revision: current.revision })); return; }
        if (!online) await prunePhotos(profile);
        const changed = online && await syncNutrition(profile);
        const entries = await readQueue(profile);
        if ((await storedSession())?.profile_id === profile) setState(current => ({
          profile, entries, revision: changed ? current.revision + 1 : current.revision,
        }));
        setError(false);
      } catch {
        housekeeping.current = undefined;
        setError(true);
      } finally {
        setSyncing(false);
      }
    }).finally(() => { running.current = undefined; });
    running.current = job;
    return job;
  }, [online, operate]);

  useEffect(() => {
    void refresh();
    const listener = AppState.addEventListener("change", next => { if (next === "active") void refresh(); });
    return () => listener.remove();
  }, [refresh]);

  const waiting = state.entries.some(entry => !entry.blocked && !entry.warnings?.length && ["photo", "meal", "repeat"].includes(entry.data.kind));
  useEffect(() => {
    if (!online || !waiting) return;
    const timer = setInterval(() => { if (AppState.currentState === "active") void refresh(); }, 30_000);
    return () => clearInterval(timer);
  }, [online, waiting, refresh]);

  // nnkienn: chờ đồng bộ đang chạy, xoá cả ảnh, bản lưu và hàng đợi trong bộ nhớ
  const clearProfile = useCallback((profile: string) => operate(async () => {
    await clearOfflineProfile(profile);
    setState(current => current.profile === profile
      ? { profile, entries: [], revision: current.revision + 1 } : current);
  }), [operate]);

  // nnkienn: lưu tác vụ trước khi báo đã ghi trên máy
  async function enqueue(entry: QueueEntry) {
    const profile = (await storedSession())?.profile_id;
    if (!profile) throw new FitApiError(401);
    await operate(async () => {
      if ((await storedSession())?.profile_id !== profile) throw new FitApiError(401);
      await putQueue(profile, entry);
      try {
        if (entry.data.kind === "photo") await prunePhotos(profile);
        const entries = await readQueue(profile);
        setState(current => ({ ...current, profile, entries }));
      } catch {
        // Tác vụ đã lưu. Lần làm mới sẽ đọc lại SQLite và thử dọn ảnh.
        setError(true);
      }
    });
    if (online) void refresh();
  }

  // nnkienn: chỉ mở khoá đúng bữa còn chờ xác nhận của hồ sơ hiện tại
  async function approve(id: string) {
    const profile = (await storedSession())?.profile_id;
    if (!profile || !online) return;
    await operate(async () => {
      if ((await storedSession())?.profile_id !== profile) return;
      const entries = await readQueue(profile);
      const entry = entries.find(item => item.id === id);
      const data = entry?.data;
      if (!entry?.warnings?.length || !data || (data.kind !== "meal" && data.kind !== "repeat")) return;
      data.body.confirm_unusual = true;
      await putQueue(profile, { ...entry, warnings: undefined });
    });
    await refresh();
  }

  // nnkienn: huỷ bản chờ xác nhận hoặc tác vụ không thể lưu
  async function discard(entry: QueueEntry) {
    const profile = (await storedSession())?.profile_id;
    if (!profile) return;
    await operate(async () => {
      if ((await storedSession())?.profile_id !== profile) return;
      const current = (await readQueue(profile)).find(item => item.id === entry.id);
      if (current) await removeQueue(profile, current);
      const entries = await readQueue(profile);
      setState(state => ({ ...state, profile, entries }));
    });
  }

  return <NutritionQueue.Provider value={{ state, online, syncing, error, refresh, enqueue, discard, approve, clearProfile }}>{children}</NutritionQueue.Provider>;
}

// nnkienn: theo dõi tác vụ lưu bữa từ các màn của app
export function useNutritionQueue() {
  const queue = useContext(NutritionQueue);
  if (!queue) throw new Error("NutritionQueueProvider missing");
  return queue;
}
