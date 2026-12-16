import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import type { ReminderView } from "@nyxara-fit/shared";

const channelId = "workouts";
const prefix = "fit-workout-";
export const pendingDisable = "fit.notifications.pending";

Notifications.setNotificationHandler({
  // nnkienn: không rung hoặc hiện thêm banner khi đang dùng Fit
  handleNotification: async () => ({
    shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false,
  }),
});

// nnkienn: luôn bảo đảm kênh Android tồn tại trước khi kiểm tra hoặc đặt lịch nhắc
async function ensureChannel(label?: string) {
  if (Platform?.OS !== "android") return true;
  let channel = await Notifications.getNotificationChannelAsync(channelId);
  if (label || !channel) {
    channel = await Notifications.setNotificationChannelAsync(channelId, {
      name: label ?? channel?.name ?? "Nhắc tập",
      importance: Notifications.AndroidImportance.DEFAULT,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    });
  }
  return channel?.importance !== Notifications.AndroidImportance.NONE;
}

// nnkienn: kiểm tra cả quyền ứng dụng và kênh nhắc tập
export async function canNotify(requestWithLabel?: string) {
  if (!await ensureChannel(requestWithLabel)) return false;
  let permission = await Notifications.getPermissionsAsync();
  if (!permission.granted && permission.canAskAgain && requestWithLabel) {
    permission = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: false, allowSound: false },
    });
  }
  return permission.granted;
}

let writes = Promise.resolve();

// nnkienn: một nơi duy nhất đối chiếu và thay lịch hệ điều hành
export function reconcileReminder(message: ReminderView["next_reminder"], clearShown = false) {
  const task = writes.then(async () => {
    const at = message && Date.parse(message.at);
    const id = message && at && at > Date.now() ? prefix + message.id + "-" + at + "-" + (message.story ?? "") : null;
    let found = false;
    for (const item of await Notifications.getAllScheduledNotificationsAsync()) {
      if (!item.identifier.startsWith(prefix)) continue;
      if (item.identifier === id && item.content.body === message?.body) found = true;
      else await Notifications.cancelScheduledNotificationAsync(item.identifier);
    }
    if (clearShown) {
      for (const item of await Notifications.getPresentedNotificationsAsync()) {
        if (item.request.identifier.startsWith(prefix)) await Notifications.dismissNotificationAsync(item.request.identifier);
      }
    }
    if (message && id && at && !found && at > Date.now() && await ensureChannel()) {
      await Notifications.scheduleNotificationAsync({
        identifier: id,
        content: { title: message.title, body: message.body, sound: false, data: { reminderId: message.id } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at), channelId },
      });
    }
  });
  writes = task.catch(() => console.warn("reminder_device_sync_failed"));
  return task;
}

// nnkienn: dọn lịch đúng phạm vi Fit khi kết thúc phiên
export async function forgetReminders() {
  await SecureStore.deleteItemAsync(pendingDisable);
  await reconcileReminder(null, true);
}

// nnkienn: xử lý cả bấm lúc khởi động lạnh và bấm khi app đang chạy
export function listenForReminder(open: (id: string) => void) {
  let handled: string | undefined;
  // nnkienn: chỉ đọc mã mờ của lịch do ứng dụng đặt
  function handle(response: Notifications.NotificationResponse | null) {
    const request = response?.notification.request;
    const id = request?.content.data?.reminderId;
    if (!request?.identifier.startsWith(prefix) || typeof id !== "string" || id === handled) return;
    handled = id;
    Notifications.clearLastNotificationResponse();
    open(id);
  }
  const listener = Notifications.addNotificationResponseReceivedListener(handle);
  handle(Notifications.getLastNotificationResponse());
  return () => listener.remove();
}
