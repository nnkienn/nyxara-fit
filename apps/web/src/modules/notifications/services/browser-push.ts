import { apiData, FitApiError, type ReminderForm } from "@nyxara-fit/shared";
import { browserApi } from "@/client/api";

// nnkienn: chuyển khóa VAPID base64url sang Uint8Array để tương thích Safari iOS và mọi trình duyệt
export function decodeVapidKey(publicKey: string): Uint8Array<ArrayBuffer> {
  const padded = publicKey + "=".repeat((4 - (publicKey.length % 4)) % 4);
  const base64 = padded.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

// nnkienn: nhận diện Web Push theo pushSupport của Newway, kể cả iPad giả Mac
export function detectPushSupport() {
  if (process.env.NODE_ENV !== "production") return "unavailable";
  if (!window.isSecureContext) return "insecure";
  if ("Notification" in window && "serviceWorker" in navigator && "PushManager" in window) {
    return Notification.permission === "denied" ? "blocked" : null;
  }
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return ios ? "ios" : "unsupported";
}

// nnkienn: đọc đăng ký thật, không dùng cờ bật từ localStorage
export async function browserSubscription() {
  if (!("serviceWorker" in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return registration?.pushManager?.getSubscription() ?? null;
}

export const notificationsRefreshEvent = "fit:notifications-refresh";

// nnkienn: báo chuông trên thanh đầu tải lại sau khi ghi bữa, uống nước hoặc đổi cài đặt
export function notifyNotificationsChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(notificationsRefreshEvent));
}

// nnkienn: hủy đúng trình duyệt, giữ service worker phục vụ ngoại tuyến
export async function clearBrowserPush(clearPending = false) {
  if (clearPending) localStorage.removeItem("fit.pending-disable");
  const subscription = await browserSubscription();
  if (subscription) await subscription.unsubscribe();
  if ("serviceWorker" in navigator) {
    const registration = await navigator.serviceWorker.getRegistration();
    for (const tag of ["fit-workout", "fit-daily-checkin"]) {
      const shown = await registration?.getNotifications?.({ tag });
      shown?.forEach(item => item.close());
    }
  }
}

// nnkienn: gửi đăng ký trình duyệt lên máy chủ, kiểm đủ hai khóa mã hóa trước khi lưu
async function registerSubscription(
  subscription: PushSubscription,
  revision: number,
  form: ReminderForm,
) {
  const keys = subscription.toJSON().keys;
  if (!keys?.p256dh || !keys.auth) throw new Error();
  apiData(await browserApi.PUT("/push-subscriptions", {
    body: { endpoint: subscription.endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth }, revision, form },
  }));
}

// nnkienn: đợi service worker sẵn sàng, xoay endpoint khi xung đột máy dùng chung và dọn nếu API từ chối
export async function enableBrowserPush(publicKey: string, revision: number, form: ReminderForm) {
  if (Notification.permission !== "granted" && await Notification.requestPermission() !== "granted") {
    return false;
  }
  const worker = await navigator.serviceWorker.ready;
  if (!worker.pushManager) throw new Error();
  const keyBytes = decodeVapidKey(publicKey);
  const existing = await worker.pushManager.getSubscription();
  let subscription = existing ?? await worker.pushManager.subscribe({
    userVisibleOnly: true, applicationServerKey: keyBytes,
  });
  let created = !existing;
  try {
    try {
      await registerSubscription(subscription, revision, form);
    } catch (failure) {
      if (existing && failure instanceof FitApiError && failure.status === 409) {
        await existing.unsubscribe();
        subscription = await worker.pushManager.subscribe({
          userVisibleOnly: true, applicationServerKey: keyBytes,
        });
        created = true;
        await registerSubscription(subscription, revision, form);
      } else {
        throw failure;
      }
    }
    return true;
  } catch (failure) {
    if (created) await subscription.unsubscribe().catch(() => undefined);
    throw failure;
  }
}

// nnkienn: chỉ gửi lại lệnh tắt khi còn đúng hồ sơ và phiên bản đã lưu
export async function flushPendingDisable() {
  const pending = localStorage.getItem("fit.pending-disable");
  if (!pending || !navigator.onLine) return;
  const [profile, revision, action] = pending.split("/");
  const me = apiData(await browserApi.GET("/profiles/me"));
  if (me.id !== profile) return;
  const result = await browserApi.PATCH("/me/notification-preferences", {
    body: { revision: Number(revision), action: action === "disable_all" ? action : "disable_device" },
  });
  if ((result.response.ok || result.response.status === 409) &&
      localStorage.getItem("fit.pending-disable") === pending) localStorage.removeItem("fit.pending-disable");
  apiData(result);
}
