import { useLanguage } from "@/components/localization/language";
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AppState, Platform, View } from "react-native";
import { Text } from "@/components/ui/typography";
import type { InterfaceCopy } from "@nyxara-fit/shared";
import { saveSession, storedSession } from "@/client/api";
import { Button, Notice, Screen, useFitStyles } from "@/components/ui/primitives";

const preference = "nyxara-fit.local-lock";
type LocalLockOptions = { enabled: boolean; toggle: () => Promise<string> };
const LockContext = createContext<LocalLockOptions | null>(null);

// nnkienn: hỏi sinh trắc học hệ điều hành, giữ việc xác thực server riêng biệt
async function authorizeDevice(copy: InterfaceCopy["security"]) {
  if (Platform.OS === "ios" && Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
    return false;
  }
  if (!await LocalAuthentication.hasHardwareAsync() || !await LocalAuthentication.isEnrolledAsync()) {
    return false;
  }
  return (await LocalAuthentication.authenticateAsync({
    promptMessage: copy.unlockPrompt,
    cancelLabel: copy.cancel,
    disableDeviceFallback: true,
    biometricsSecurityLevel: "strong",
  })).success;
}

// nnkienn: khóa lớp màn hình khi mở app hoặc quay lại từ nền
export function LocalLock({ children }: { children: ReactNode }) {
  const styles = useFitStyles();
  const { t } = useLanguage();
  const [enabled, setEnabled] = useState(false);
  const [locked, setLocked] = useState(true);
  const [ready, setReady] = useState(false);
  const [sessionRevision, setSessionRevision] = useState(0);
  const [error, setError] = useState("");
  const prompting = useRef(false);

  useEffect(() => {
    let active = true;
    void Promise.all([SecureStore.getItemAsync(preference), storedSession()]).then(([option, session]) => {
      if (!active) return;
      setEnabled(option === "on");
      setLocked(option === "on" && !!session);
    }).catch(() => {
      if (active) setError(t.error);
    }).finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background" && enabled && !prompting.current) {
        setLocked(true);
        void storedSession().then((session) => {
          if (!session) setLocked(false);
        }).catch(() => setError(t.error));
      }
    });
    return () => subscription.remove();
  }, [enabled, t.error]);

  // nnkienn: bật hoặc tắt tùy chọn sau khi chủ thiết bị xác nhận
  async function toggle() {
    if (prompting.current) return "";
    prompting.current = true;
    try {
      if (!await authorizeDevice(t.security)) return t.security.unlockUnavailable;
      const next = !enabled;
      await SecureStore.setItemAsync(preference, next ? "on" : "off");
      setEnabled(next);
      return "";
    } catch {
      return t.error;
    } finally {
      prompting.current = false;
    }
  }

  // nnkienn: mở lại màn hình cá nhân khi hệ điều hành chấp nhận sinh trắc
  async function unlock() {
    if (prompting.current) return;
    prompting.current = true;
    setError("");
    try {
      if (await authorizeDevice(t.security)) setLocked(false);
      else setError(t.security.unlockUnavailable);
    } catch {
      setError(t.error);
    } finally {
      prompting.current = false;
    }
  }

  // nnkienn: mất quyền sinh trắc vẫn có thể bỏ token và đăng nhập lại
  async function reset() {
    try {
      await saveSession(null);
      setSessionRevision((current) => current + 1);
      setError("");
      setLocked(false);
    } catch {
      setError(t.error);
    }
  }

  if (!ready) return <Screen><Notice text={t.loading} /></Screen>;
  return <LockContext.Provider value={{ enabled, toggle }}>
    {/* Giữ điều hướng và luồng OAuth đang chờ trong bộ nhớ khi app ra nền. */}
    <View key={sessionRevision} style={{ flex: 1, display: locked ? "none" : "flex" }}>
      {children}
    </View>
    {locked && <Screen><View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.title}>{t.security.storedBiometrics}</Text>
      {error ? <Notice text={error} alert /> : null}
      <Button title={t.security.unlock} onPress={unlock} />
      <Button title={t.security.localSignOut} onPress={reset} variant="secondary" />
    </View></Screen>}
  </LockContext.Provider>;
}

// nnkienn: màn hình tài khoản dùng chung tùy chọn khóa của app
export function useLocalLock() {
  const options = useContext(LockContext);
  if (!options) throw new Error("LocalLock is required");
  return options;
}
