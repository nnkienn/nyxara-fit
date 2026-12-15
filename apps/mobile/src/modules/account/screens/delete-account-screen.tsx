import { useLanguage } from "@/components/localization/language";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { Text, TextInput } from "@/components/ui/typography";
import { apiData, type components } from "@nyxara-fit/shared";
import { nativeApi, nativeError } from "@/client/api";
import { deleteAccount } from "@/modules/auth/services/auth";
import { Button, Notice, Screen, useFitStyles } from "@/components/ui/primitives";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { availableProviders, deleteWithProvider, usesNativeApple, type Provider } from "@/modules/auth/services/provider-login";

// nnkienn: mở luồng xóa và xác thực lại ngay trong ứng dụng
export default function DeleteAccountScreen() {
  const styles = useFitStyles();
  const { t } = useLanguage();
  const [askConfirmation, dialog] = useConfirmDialog();
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [requiresCode, setRequiresCode] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [methods, setMethods] = useState<components["schemas"]["SignInMethods"]>();
  const [providers, setProviders] = useState<Provider[]>([]);

  // nnkienn: cho phép tải lại yêu cầu xác thực nếu mất mạng khi mở màn hình
  async function loadRequirements() {
    setError("");
    try {
      const [factor, credentials, options] = await Promise.all([
        nativeApi.GET("/auth/2fa"), nativeApi.GET("/auth/methods"), availableProviders(),
      ]);
      setRequiresCode(apiData(factor).enabled);
      const stored = apiData(credentials);
      setMethods(stored);
      setProviders(options.filter((provider) => stored.providers.includes(provider)));
    } catch (failure) {
      setError(nativeError(failure, t));
    }
  }

  useEffect(() => { void loadRequirements(); }, []);

  // nnkienn: chỉ gửi yêu cầu đã xác nhận và xoá mật khẩu khỏi trạng thái màn hình khi xong
  async function remove(provider?: Provider) {
    setBusy(true);
    setError("");
    try {
      if (provider) {
        const deleted = await deleteWithProvider(provider, requiresCode ? code.trim() : undefined);
        if (!deleted) return;
      } else {
        await deleteAccount(password, requiresCode ? code.trim() : undefined);
      }
      setPassword("");
      setCode("");
      setDone(true);
    } catch (failure) {
      setError(nativeError(failure, t));
    } finally {
      if (provider && !usesNativeApple(provider)) router.dismissTo("/delete-account");
      setBusy(false);
    }
  }

  // nnkienn: yêu cầu xác nhận thao tác xóa vĩnh viễn
  async function confirm(provider?: Provider) {
    const result = await askConfirmation({ title: t.security.deleteConfirm, cancelLabel: t.security.cancel,
      actionLabel: t.security.deleteAccount, destructive: true, large: true });
    if (result === "confirmed") await remove(provider);
  }

  return <Screen>
    {dialog}
    <View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.title}>{t.security.deleteTitle}</Text>
      {done ? <>
        <Notice text={t.security.deleteDone} />
        <Button title={t.login} onPress={() => router.replace("/")} />
      </> : <>
        <Text style={styles.body}>{t.security.deleteDetails}</Text>
        <Text style={styles.muted}>{t.security.deleteRetention}</Text>
        {methods?.managed && <Notice text={t.security.managedByFamily} />}
        {methods?.password && <><Text style={styles.body}>{t.security.oldPassword}</Text>
        <TextInput accessibilityLabel={t.security.oldPassword} secureTextEntry
          value={password} onChangeText={setPassword} maxLength={128}
          autoComplete="current-password" editable={!busy} style={styles.input} /></>}
        {requiresCode && <>
          <Text style={styles.body}>{t.security.twoFactorCode}</Text>
          <TextInput accessibilityLabel={t.security.twoFactorCode} autoCapitalize="none"
            autoCorrect={false} autoComplete="one-time-code" maxLength={16}
            value={code} onChangeText={setCode} editable={!busy} style={styles.input} />
        </>}
        {error ? <Notice text={error} alert /> : null}
        {requiresCode === undefined ? error
          ? <Button title={t.retry} onPress={loadRequirements} /> : <Notice text={t.loading} />
          : <>
            {methods?.password && <Button title={busy ? t.loading : t.security.deleteAccount} variant="destructive"
              onPress={() => confirm()} disabled={busy || !password || (requiresCode && code.trim().length < 6)} />}
            {providers.map((provider) => <Button key={provider} variant="secondary"
              icon={provider === "google" ? require("../../../../../../packages/shared/assets/sign-in-google.png")
                : provider === "apple" ? require("../../../../../../packages/shared/assets/sign-in-apple.png")
                : undefined}
              title={t.security.continueWith + " " + t.security[provider]}
              onPress={() => confirm(provider)} disabled={busy || (requiresCode && code.trim().length < 6)} />)}
          </>}
      </>}
    </View>
  </Screen>;
}
