import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import type { ReminderView } from "@nyxara-fit/shared";

const channelId = "workouts";
const prefixes = ["fit-workout-", "fit-checkin-"] as const;
export const pendingDisable = "fit.notifications.pending";

type ScheduledMessage = NonNullable<ReminderView["next_reminder"]>;

function isFitIdentifier(identifier?: string | null) {
  return Boolean(identifier && prefixes.some(item => identifier.startsWith(item)));
}

function identifierFor(message: ScheduledMessage, at: number) {
  const prefix = message.kind === "daily_checkin" ? "fit-checkin-" : "fit-workout-";
  return prefix + message.id + "-" + at + "-" + (message.story ?? "");
}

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

// nnkienn: một nơi duy nhất đối chiếu và thay lịch hệ điều hành cho cả nhắc tập lẫn nhắc cuối ngày
export function reconcileReminder(
  input: ReminderView["next_reminder"] | readonly (ReminderView["next_reminder"] | null | undefined)[],
  clearShown = false,
) {
  const list = Array.isArray(input) ? input : [input];
  const task = writes.then(async () => {
    const desired = new Map<string, { message: ScheduledMessage; at: number }>();
    for (const message of list) {
      const at = message && Date.parse(message.at);
      if (message && at && at > Date.now()) {
        desired.set(identifierFor(message, at), { message, at });
      }
    }
    const kept = new Set<string>();
    for (const item of await Notifications.getAllScheduledNotificationsAsync()) {
      if (!isFitIdentifier(item.identifier)) continue;
      const target = desired.get(item.identifier);
      if (target && item.content.body === target.message.body && item.content.title === target.message.title) {
        kept.add(item.identifier);
      } else {
        await Notifications.cancelScheduledNotificationAsync(item.identifier);
      }
    }
    if (clearShown) {
      for (const item of await Notifications.getPresentedNotificationsAsync()) {
        if (isFitIdentifier(item.request.identifier)) {
          await Notifications.dismissNotificationAsync(item.request.identifier);
        }
      }
    }
    if (desired.size > 0 && await ensureChannel()) {
      for (const [id, { message, at }] of desired) {
        if (kept.has(id) || at <= Date.now()) continue;
        await Notifications.scheduleNotificationAsync({
          identifier: id,
          content: { title: message.title, body: message.body, sound: false, data: { reminderId: message.id } },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at), channelId },
        });
      }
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
    if (!isFitIdentifier(request?.identifier) || typeof id !== "string" || id === handled) return;
    handled = id;
    Notifications.clearLastNotificationResponse();
    open(id);
  }
  const listener = Notifications.addNotificationResponseReceivedListener(handle);
  handle(Notifications.getLastNotificationResponse());
  return () => listener.remove();
}
