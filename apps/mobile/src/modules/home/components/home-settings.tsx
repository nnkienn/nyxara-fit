import { LanguageSwitch,useLanguage } from "@/components/localization/language";
import { Directory } from "expo-file-system";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { Text, TextInput } from "@/components/ui/typography";
import { apiData, languageNames, type components } from "@nyxara-fit/shared";
import { useFitAppearance,useThemeStyle } from "@/components/ui/appearance";
import { ButtonSurface,Button,Icon,Notice,Screen,useFitStyles } from "@/components/ui/primitives";
import { AppearanceSettings } from "@/components/ui/appearance-settings";


import type { useHome } from "../hooks/use-home";
import { createSettingsStyles } from "./home-styles";
import { nativeApi, nativeError } from "@/client/api";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { authorize, availableProviders, type Provider } from "@/modules/auth/services/provider-login";
import { LegalLinks } from "@/modules/health/components/legal-links";
import { RescuePreference } from "./rescue-preference";

// nnkienn: cả hàng có thể bấm và trạng thái nhấn rõ trên thiết bị cảm ứng
function SettingRow({ title, detail, onPress, divided = false, disabled = false }: {
  title: string; detail?: string; onPress: () => void; divided?: boolean; disabled?: boolean;
}) {
  const settingsStyles = useThemeStyle(createSettingsStyles);
  const { theme } = useFitAppearance();
  return <ButtonSurface accessibilityLabel={detail ? `${title}. ${detail}` : title}
    disabled={disabled} onPress={onPress}
    style={[settingsStyles.item, divided && settingsStyles.separator]}>
    <View style={settingsStyles.itemCopy}>
      <Text style={settingsStyles.itemTitle}>{title}</Text>
      {detail && <Text style={settingsStyles.itemDetail}>{detail}</Text>}
    </View>
    <Icon name="back" size={18} color={theme.primary} style={{ transform: [{ scaleX: -1 }] }} />
  </ButtonSurface>;
}

// nnkienn: ghép các mục cài đặt trên app
export function HomeSettings({ model }: { model: ReturnType<typeof useHome> & { id: string; status: NonNullable<ReturnType<typeof useHome>["status"]> } }) {
  const {
    view, easy, t, dialog, settingsStyles, styles, error, status, setEdit, changeMode, id, busy, setView,
    confirmSignOut, lock, setError, managed, locale, askConfirmation, changeLanguage, mode,
  } = model;
  const simple = mode === "simple";
  if (view === "data" || view === "withdraw") return <MyData key={view} id={id} simple={simple}
    withdraw={view === "withdraw"} onWithdraw={() => setView("withdraw")}
    onSaved={() => model.finishWithdrawal(id)} />;
    const title = view === "settings" ? easy.settings
      : view === "account" ? t.security.title : t.security.deviceOptions;
    if (!simple) return <Screen>
      {dialog}
      <View style={settingsStyles.heading}>
        <Text accessibilityRole="header" style={styles.title}>{title}</Text>
        {view === "settings" && <Text style={styles.muted}>{t.settings.description}</Text>}
      </View>
      {!!error && <Notice text={error} alert />}
      {view === "settings" ? <>
        {status.stage === "ready" && <View style={settingsStyles.group}>
          <Text accessibilityRole="header" style={styles.header}>{t.profile}</Text>
          <View style={[styles.panel, settingsStyles.list]}>
            <SettingRow title={t.profileForm.edit} detail={t.settings.profileHint} onPress={() => setEdit("profile")} />
            {status.plan_status !== "needs_screening" && <>
              <SettingRow divided title={t.settings.screening} detail={t.settings.screeningHint} onPress={() => setEdit("screening")} />
              {status.screening && <Notice text={status.screening.advice} alert={status.plan_status === "stopped"} />}
            </>}
          </View>
        </View>}
        <View style={settingsStyles.group}>
          <Text accessibilityRole="header" style={styles.header}>{t.settings.preferences}</Text>
          <View style={[styles.panel, settingsStyles.list]}>
            <SettingRow title={t.entry.changeMode} detail={status.recommended_ui_mode === "simple" ? t.entry.recommendedSimple : t.entry.standard}
              onPress={() => changeMode(id)} disabled={busy} />
            <View style={[settingsStyles.item, settingsStyles.separator]}>
              <Text style={[settingsStyles.itemTitle, settingsStyles.itemCopy]}>{t.settings.language}</Text>
              <LanguageSwitch />
            </View>
            <AppearanceSettings />
            {status.stage === "ready" && <RescuePreference />}
          </View>
        </View>
        <View style={settingsStyles.group}>
          <Text accessibilityRole="header" style={styles.header}>{t.settings.account}</Text>
          <View style={[styles.panel, settingsStyles.list]}>
            <SettingRow title={t.myData.title} onPress={() => setView("data")} />
            <SettingRow divided title={t.security.deviceOptions} onPress={() => setView("device")} />
            <SettingRow divided title={t.logout} detail={t.settings.logoutHint} onPress={confirmSignOut} disabled={busy} />
          </View>
        </View>
        <LegalLinks simple={false} />
      </> : view === "device" && <View style={[styles.panel, settingsStyles.list]}>
        <SettingRow title={lock.enabled ? t.security.disableBiometrics : t.security.enableBiometrics}
          onPress={async () => { setError(await lock.toggle()); }} disabled={busy} />
        {!managed && <SettingRow divided title={t.security.deleteAccount}
          onPress={() => router.push("/delete-account")} disabled={busy} />}
      </View>}
    </Screen>;
    const nextLanguage = locale === "vi" ? "en" : "vi";
    const choices = view === "account" ? [
      { title: t.security.deviceOptions, open: () => setView("device") },
      { title: t.logout, open: confirmSignOut },
    ] : view === "device" ? [
      { title: lock.enabled ? t.security.disableBiometrics : t.security.enableBiometrics,
        open: async () => { setError(await lock.toggle()); } },
      ...(managed ? [] : [{ title: t.security.deleteAccount, open: () => router.push("/delete-account") }]),
    ] : [
      { title: t.myData.title, open: () => setView("data") },
      { title: t.entry.changeMode, open: () => changeMode(id) },
      { title: t.security.title, open: () => setView("account") },
      { title: `${t.settings.language}: ${languageNames[nextLanguage]}`, open: async () => {
        const result = await askConfirmation({
          title: t.settings.language, detail: languageNames[nextLanguage], large: true,
          cancelLabel: t.security.cancel, actionLabel: t.coach.continue,
        });
        if (result === "confirmed") await changeLanguage(nextLanguage);
      } },
    ];
    return <Screen>
      {dialog}
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      {!!error && <Notice text={error} alert large />}
      {view === "settings" && <Text style={styles.simpleBody}>{t.entry.simple}</Text>}
      {view === "settings" && <LegalLinks simple />}
      <SimpleSettings key={view} title={title} choices={choices} busy={busy} />
    </Screen>;
}

// nnkienn: hiện các mục cài đặt thành lựa chọn, giữ một nút thao tác và Quay lại trên thanh đầu
function SimpleSettings({ title, choices, busy }: {
  title: string; choices: { title: string; open: () => unknown; disabled?: boolean }[]; busy: boolean;
}) {
  const { t } = useLanguage();
  const styles = useFitStyles();
  const [selected, setSelected] = useState<string>();
  const choice = choices.find(option => option.title === selected);
  return <>
    <View accessibilityRole="radiogroup" accessibilityLabel={title} style={styles.row}>
      {choices.map(option => <ButtonSurface key={option.title} accessibilityRole="radio"
        accessibilityState={{ checked: selected === option.title }} disabled={busy} onPress={() => setSelected(option.title)}
        style={[styles.button, styles.secondary, styles.large, selected === option.title && styles.controlSelected]}>
        <Text style={styles.simpleBody}>{option.title}</Text>
      </ButtonSurface>)}
    </View>
    <Button title={t.coach.continue} large busy={busy} disabled={!choice || choice.disabled} onPress={() => { void choice?.open(); }} />
  </>;
}

// nnkienn: lưu tệp vào thư mục người dùng chọn và rút đồng ý bằng phương thức đã liên kết
function MyData({ id, simple, withdraw, onWithdraw, onSaved }: {
  id: string; simple: boolean; withdraw: boolean; onWithdraw: () => void; onSaved: () => Promise<void>;
}) {
  const { t } = useLanguage();
  const copy = t.myData;
  const styles = useFitStyles();
  const [confirm, dialog] = useConfirmDialog();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [methods, setMethods] = useState<components["schemas"]["SignInMethods"]>();
  const [factor, setFactor] = useState(false);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const body = simple ? styles.simpleBody : styles.body;

  useEffect(() => {
    if (!withdraw) return;
    const controller = new AbortController();
    const { signal } = controller;
    void Promise.all([nativeApi.GET("/auth/methods", { signal }), nativeApi.GET("/auth/2fa", { signal }),
      availableProviders()]).then(([credentials, mfa, options]) => {
      if (signal.aborted) return;
      const stored = apiData(credentials);
      setFactor(apiData(mfa).enabled);
      setMethods({ ...stored, providers: options.filter(value => stored.providers.includes(value)) });
    }).catch(failure => { if (!signal.aborted) setError(nativeError(failure, t)); });
    return () => controller.abort();
  }, [withdraw, t]);

  // nnkienn: ghi trực tiếp dữ liệu trả về, không tạo thêm bản sao trong ứng dụng
  async function download() {
    setError("");
    setSaved(false);
    setBusy(true);
    try {
      const directory = await Directory.pickDirectoryAsync();
      const data = apiData(await nativeApi.GET("/profiles/{profile_id}/data", {
        params: { path: { profile_id: id } }, parseAs: "text",
      }));
      const file = directory.createFile("nyxara-fit-" + Date.now() + ".json", "application/json");
      await file.write(data);
      setSaved(true);
    } catch (failure) {
      setError(nativeError(failure, t));
    } finally {
      setBusy(false);
    }
  }

  // nnkienn: kiểm tra lại danh tính sau khi xác nhận xoá, giữ phiên hiện tại
  async function submit(provider?: Provider) {
    if (!methods || busy) return;
    if (await confirm({ title: copy.confirm, cancelLabel: t.security.cancel,
      actionLabel: copy.withdraw, destructive: !simple, large: simple }) !== "confirmed") return;
    setBusy(true);
    setError("");
    try {
      const proof = provider ? await authorize(provider, "withdraw") : { password };
      if (!proof) return;
      apiData(await nativeApi.POST("/profiles/{profile_id}/withdraw-consent", {
        params: { path: { profile_id: id } },
        body: methods.managed ? { code: code.trim() } : { ...proof, code: factor ? code.trim() : undefined },
      }));
      await onSaved();
    } catch (failure) {
      setError(nativeError(failure, t));
    } finally {
      setBusy(false);
    }
  }

  const choices = [
    { title: copy.download, open: download },
    { title: copy.withdraw, open: onWithdraw },
  ];
  const actions = [
    ...(methods?.managed || methods?.password ? [{
      title: copy.withdraw, open: () => submit(), disabled: methods.password && !password,
    }] : []),
    ...(methods?.providers.map(provider => ({
      title: t.security.continueWith + " " + t.security[provider], open: () => submit(provider), disabled: false,
    })) ?? []),
  ];
  const label = methods?.managed ? t.security.managedCode : t.security.twoFactorCode;
  const input = [styles.input, simple && styles.simpleInput];
  return <Screen>
    {dialog}
    <View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.title}>{withdraw ? copy.withdraw : copy.title}</Text>
      {!!error && <Notice text={error} alert large={simple} />}
      {saved && <Notice text={copy.saved} large={simple} />}
      {!withdraw ? simple ? <SimpleSettings title={copy.title} choices={choices} busy={busy} />
        : choices.map(item => <Button key={item.title} title={item.title} variant="secondary"
            disabled={busy} onPress={item.open} />)
      : <>
        <Text style={body}>{copy.details}</Text>
        <Text style={body}>{copy.before}</Text>
        {methods?.password && <><Text style={body}>{t.security.oldPassword}</Text>
          <TextInput style={input} secureTextEntry autoComplete="current-password" maxLength={128}
            accessibilityLabel={t.security.oldPassword} value={password} onChangeText={setPassword} editable={!busy} /></>}
        {methods?.managed && <Text style={body}>{copy.pairing}</Text>}
        {(methods?.managed || factor) && <><Text style={body}>{label}</Text>
          <TextInput style={input} autoComplete="one-time-code" autoCapitalize="none" autoCorrect={false}
            keyboardType={methods?.managed ? "number-pad" : "default"} maxLength={methods?.managed ? 6 : 16}
            accessibilityLabel={label} value={code} onChangeText={setCode} editable={!busy} /></>}
        {!methods ? !error && <Notice text={t.loading} large={simple} /> : !actions.length
          ? <Notice text={copy.unavailable} large={simple} />
          : simple && actions.length > 1 ? <SimpleSettings title={copy.withdraw} choices={actions} busy={busy || (factor && code.trim().length < 6)} />
          : actions.map(item => <Button key={item.title} title={item.title} large={simple}
              disabled={busy || ((methods.managed || factor) && code.trim().length < 6) ||
                item.disabled} onPress={item.open} />)}
      </>}
    </View>
  </Screen>;
}
