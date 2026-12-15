import { apiData, type ReminderForm } from "@nyxara-fit/shared";
import { browserApi } from "@/client/api";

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

// nnkienn: hủy đúng trình duyệt, giữ service worker phục vụ ngoại tuyến
export async function clearBrowserPush() {
  const subscription = await browserSubscription();
  if (subscription) await subscription.unsubscribe();
  if ("serviceWorker" in navigator) {
    const registration = await navigator.serviceWorker.getRegistration();
    const shown = await registration?.getNotifications?.({ tag: "fit-workout" });
    shown?.forEach(item => item.close());
  }
}

// nnkienn: chỉ tạo đăng ký từ thao tác trực tiếp, dọn đăng ký dở khi API từ chối
export async function enableBrowserPush(publicKey: string, revision: number, form: ReminderForm) {
  if (Notification.permission !== "granted" && await Notification.requestPermission() !== "granted") {
    return false;
  }
  const worker = await navigator.serviceWorker.getRegistration();
  if (!worker?.active) throw new Error();
  const existing = await worker.pushManager.getSubscription();
  const subscription = existing ?? await worker.pushManager.subscribe({
    userVisibleOnly: true, applicationServerKey: publicKey,
  });
  try {
    const keys = subscription.toJSON().keys;
    if (!keys?.p256dh || !keys.auth) throw new Error();
    apiData(await browserApi.PUT("/push-subscriptions", {
      body: { endpoint: subscription.endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth }, revision, form },
    }));
    return true;
  } catch (failure) {
    if (!existing) await subscription.unsubscribe();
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
