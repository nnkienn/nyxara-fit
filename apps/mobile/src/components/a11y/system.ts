import { useSyncExternalStore } from "react";
import { AccessibilityInfo, Platform } from "react-native";

let reduceMotion = true;
let screenReader = false;
const listeners = new Set<() => void>();
let stopWatching: (() => void) | undefined;

// nnkienn: giữ giá trị mới nhất nếu sự kiện đến trước kết quả đọc cài đặt
function watch(
  event: "reduceMotionChanged" | "screenReaderChanged",
  read: () => Promise<boolean>,
  update: (enabled: boolean) => void,
) {
  let active = true;
  let receivedEvent = false;
  const subscription = AccessibilityInfo.addEventListener(event, enabled => {
    receivedEvent = true;
    update(enabled);
    listeners.forEach(listener => listener());
  });
  void read().then(enabled => {
    if (!active || receivedEvent) return;
    update(enabled);
    listeners.forEach(listener => listener());
  }, () => { if (active && !receivedEvent) console.warn(event); });
  return () => { active = false; subscription.remove(); };
}

// nnkienn: dùng một cặp listener hệ điều hành cho tất cả thành phần
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!stopWatching) {
    const stopMotion = watch("reduceMotionChanged", AccessibilityInfo.isReduceMotionEnabled, enabled => { reduceMotion = enabled; });
    const stopReader = watch("screenReaderChanged", AccessibilityInfo.isScreenReaderEnabled, enabled => { screenReader = enabled; });
    stopWatching = () => { stopMotion(); stopReader(); };
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size) return;
    stopWatching?.();
    stopWatching = undefined;
    reduceMotion = true;
    screenReader = false;
  };
}

// nnkienn: theo dõi trực tiếp cài đặt giảm chuyển động
export function useReduceMotion() {
  return useSyncExternalStore(subscribe, () => reduceMotion);
}

// nnkienn: chỉ đọc thông báo khi trình đọc màn hình đang bật
function announce(message: string) {
  if (!screenReader) return;
  if (Platform.OS === "ios") AccessibilityInfo.announceForAccessibilityWithOptions(message, { queue: true });
  else AccessibilityInfo.announceForAccessibility(message);
}

// nnkienn: dùng vùng thông báo Android khi trạng thái hiện ngay trong giao diện
export function useAnnounce() {
  const enabled = useSyncExternalStore(subscribe, () => screenReader);
  return { announce, liveRegion: enabled && Platform.OS === "android" ? "polite" as const : undefined };
}
