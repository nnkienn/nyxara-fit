import * as SecureStore from "expo-secure-store";
import { apiData, type ReminderView } from "@nyxara-fit/shared";
import { nativeApiForProfile, storedSession } from "@/client/api";
import { canNotify, pendingDisable, reconcileReminder } from "./device";

let sequence = 0;
const listeners = new Set<(view: ReminderView | undefined) => void>();

// nnkienn: cho chuông trên thanh đầu nhận trạng thái mới nhất sau mỗi lần đồng bộ
export function subscribeReminderView(listener: (view: ReminderView | undefined) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function publishReminderView(view: ReminderView | undefined) {
  listeners.forEach(listener => listener(view));
}

// nnkienn: đồng bộ lệnh tắt trước khi nhận lịch mới, bỏ phản hồi của phiên cũ
export async function syncReminder(): Promise<ReminderView | undefined> {
  const request = ++sequence;
  const session = await storedSession();
  if (!session) {
    await reconcileReminder(null, true);
    return;
  }
  const api = nativeApiForProfile(session.profile_id);
  const pending = await SecureStore.getItemAsync(pendingDisable);
  if (pending) {
    const [owner, revision, action] = pending.split("/");
    if (owner === session.profile_id) {
      const result = await api.PATCH("/me/notification-preferences", {
        body: { action: action === "disable_all" ? action : "disable_device", revision: Number(revision) },
      });
      if (result.response.status !== 409) apiData(result);
    }
    if (request !== sequence) return;
    await SecureStore.deleteItemAsync(pendingDisable);
  }
  const allowed = await canNotify();
  if (!allowed) await reconcileReminder(null, true);
  const state = apiData(allowed ? await api.PATCH("/me/notification-preferences", { body: { action: "sync" } }) :
    await api.GET("/me/notification-preferences"));
  if (request === sequence && session.profile_id === (await storedSession())?.profile_id) {
    const items = allowed && state.this_device ? [state.next_reminder, state.next_checkin] : [];
    await reconcileReminder(items, !state.this_device);
    publishReminderView(state);
  }
  return state;
}

// nnkienn: làm mới từ sự kiện nền, lỗi mạng giữ lịch đã đặt tới lần kết nối sau
export function refreshReminders(cancelCurrent = false) {
  if (cancelCurrent) {
    sequence++;
    void reconcileReminder(null, true).catch(() => console.warn("reminder_cleanup_failed"));
  }
  void syncReminder().catch(() => console.warn("reminder_sync_pending"));
}

// nnkienn: hủy ngay khi tắt offline, giữ phiên bản để không ghi đè lựa chọn mới
export async function queueDisable(profile: string, view: ReminderView, action: "disable_device" | "disable_all") {
  sequence++;
  await SecureStore.setItemAsync(pendingDisable, [profile, view.revision, action].join("/"));
  await reconcileReminder(null, true);
}
