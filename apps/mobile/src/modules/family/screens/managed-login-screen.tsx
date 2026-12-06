import { useLanguage } from "@/components/localization/language";
import { CameraView, useCameraPermissions } from "expo-camera";
import { router } from "expo-router";
import { useRef, useState } from "react";
import { View } from "react-native";
import { Text, TextInput } from "@/components/ui/typography";
import { FitApiError } from "@nyxara-fit/shared";
import { nativeError } from "@/client/api";
import { loginManaged } from "@/modules/auth/services/auth";
import { Button, Notice, Screen, styles } from "@/components/ui/primitives";

// nnkienn: nhập mã hoặc quét QR đã cấp cho tài khoản không cần email
export default function ManagedLoginScreen() {
  const { t } = useLanguage();
  const [code, setCode] = useState("");
  const [scan, setScan] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const [permission, requestPermission] = useCameraPermissions();

  // nnkienn: khóa việc gửi khi camera phát nhiều sự kiện cho cùng mã QR
  async function submit(value: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setScan(false);
    setBusy(true);
    setError("");
    try {
      await loginManaged(value);
      router.replace("/");
    } catch (failure) {
      setError(failure instanceof FitApiError && failure.message ? failure.message : nativeError(failure, t));
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  // nnkienn: camera chỉ bắt đầu sau thao tác người dùng và được cấp quyền
  async function startScan() {
    const access = permission?.granted ? permission : await requestPermission();
    if (!access.granted) {
      setError(t.security.scanHelp);
      return;
    }
    setError("");
    setScan(true);
  }

  // nnkienn: chỉ truyền mã có định dạng QR của luồng ghép hồ sơ vào API
  function scanned(data: string) {
    let token: string | null = null;
    try {
      const url = new URL(data);
      if (url.protocol === "https:" && url.pathname === "/managed-login") {
        token = new URLSearchParams(url.hash.slice(1)).get("code");
      }
    } catch {
      // Mã không phải đường dẫn Nyxara Fit.
    }
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
      setScan(false);
      setError(t.security.scanInvalid);
      return;
    }
    void submit(token);
  }

  return <Screen><View style={styles.panel}>
    <Text accessibilityRole="header" style={styles.title}>{t.security.managedLogin}</Text>
    {error ? <Notice text={error} alert /> : null}
    {scan ? <>
      <CameraView style={{ height: 280 }} barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
        onBarcodeScanned={({ data }) => scanned(data)} />
      <Button large title={t.security.cancel} onPress={() => setScan(false)} secondary />
    </> : <>
      <Text style={styles.simpleBody}>{t.security.managedCode}</Text>
      <TextInput accessibilityLabel={t.security.managedCode} value={code}
        onChangeText={setCode} autoComplete="one-time-code" keyboardType="number-pad"
        maxLength={6} style={[styles.input, styles.simpleInput]} />
      <Button large title={busy ? t.loading : t.login} onPress={() => submit(code)}
        disabled={busy || !/^[0-9]{6}$/.test(code)} />
      <Text style={styles.simpleBody}>{t.security.scanHelp}</Text>
      <Button large title={t.security.scanQr} onPress={startScan} disabled={busy} secondary />
    </>}
  </View></Screen>;
}
