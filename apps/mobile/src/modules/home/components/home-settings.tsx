import { LanguageSwitch,useLanguage } from "@/components/localization/language";
import { Directory } from "expo-file-system";
import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Linking, Share, View } from "react-native";
import { Text, TextInput } from "@/components/ui/typography";
import { apiData, FitApiError, languageNames, type components, type FitIconName } from "@nyxara-fit/shared";
import { useFitAppearance,useThemeStyle } from "@/components/ui/appearance";
import { ButtonSurface,Button,Icon,Notice,Screen,useFitStyles } from "@/components/ui/primitives";
import { AppearanceSettings } from "@/components/ui/appearance-settings";


import type { useHome } from "../hooks/use-home";
import { createSettingsStyles } from "./home-styles";
import { clearSessionUiState, nativeApi, nativeApiForProfile, nativeError } from "@/client/api";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { authorize, type Provider } from "@/modules/auth/services/provider-login";
import { useNutritionQueue } from "@/modules/journal/hooks/use-nutrition-queue";
import { resumeQueuedPhotos } from "@/modules/journal/services/nutrition-sync";
import { publicDocUrl, usePublicUrls, type PublicDocKey } from "@/modules/health/components/legal-links";
import { RescuePreference } from "./rescue-preference";
import { UserMemorySettings } from "./user-memory";

// nnkienn: cả hàng có thể bấm, có hộp biểu tượng đồng bộ với web
function SettingRow({ title, detail, icon, tone, onPress, divided = false, disabled = false }: {
  title: string; detail?: string; icon?: FitIconName; tone?: "water" | "danger";
  onPress: () => void; divided?: boolean; disabled?: boolean;
}) {
  const settingsStyles = useThemeStyle(createSettingsStyles);
  const { theme } = useFitAppearance();
  const iconColor = tone === "danger" ? theme.danger : tone === "water" ? theme.waterStrong : theme.primaryStrong;
  return <ButtonSurface accessibilityLabel={detail ? `${title}. ${detail}` : title}
    disabled={disabled} onPress={onPress}
    style={[settingsStyles.item, divided && settingsStyles.separator]}>
    {icon && <View style={[
      settingsStyles.itemIcon,
      tone === "water" && settingsStyles.itemIconWater,
      tone === "danger" && settingsStyles.itemIconDanger,
    ]}>
      <Icon name={icon} size={18} color={iconColor} />
    </View>}
    <View style={settingsStyles.itemCopy}>
      <Text style={[settingsStyles.itemTitle, tone === "danger" && settingsStyles.itemTitleDanger]}>{title}</Text>
      {detail && <Text style={settingsStyles.itemDetail}>{detail}</Text>}
    </View>
    <Icon name="forward" size={18} color={tone === "danger" ? theme.danger : theme.muted} />
  </ButtonSurface>;
}

// nnkienn: ghép các mục cài đặt trên app
export function HomeSettings({ model }: { model: ReturnType<typeof useHome> & { id: string; status: NonNullable<ReturnType<typeof useHome>["status"]> } }) {
  const {
    view, easy, t, dialog, settingsStyles, styles, error, status, setEdit, changeMode, id, busy, setView,
    confirmSignOut, lock, setError, managed, locale, askConfirmation, changeLanguage, mode, saveStartingGoal,
  } = model;
  const simple = mode === "simple";
  const [billing, setBilling] = useState(false);
  const docUrls = usePublicUrls(model.publicUrls);
  const canChangeGoal = status.stage === "ready" && !status.choose_starting_goal;
  const goalLabels = simple ? easy.startingGoal : t.startingGoal;
  const openPublicDoc = (page: PublicDocKey) => {
    const url = publicDocUrl(page, locale, docUrls);
    if (!url) return;
    setError("");
    void Linking.openURL(url).catch(() => setError(t.error));
  };
  const helpDocs: { key: PublicDocKey; title: string }[] = [
    { key: "privacy", title: t.legal.privacy.title },
    { key: "terms", title: t.legal.terms.title },
    { key: "guide", title: t.entry.guide },
    { key: "faq", title: t.entry.faq },
  ];
  if (view === "goal") return <Screen>
    {dialog}
    <Text accessibilityRole="header" style={styles.title}>{goalLabels.title}</Text>
    {!!error && <Notice text={error} alert large={simple} />}
    <SimpleSettings title={goalLabels.title} busy={busy}
      choices={(["meal", "training"] as const).map(goal => ({
        title: goalLabels[goal], disabled: goal === status.starting_goal,
        open: async () => {
          if (simple && await askConfirmation({
            title: t.startingGoal.confirm, detail: goalLabels[goal], large: true,
            cancelLabel: t.security.cancel, actionLabel: t.startingGoal.save,
          }) !== "confirmed") return;
          await saveStartingGoal(goal);
        },
      }))} />
  </Screen>;
  if (view === "memory") return <UserMemorySettings key={id} simple={simple} />;
  if (view === "ai") return <AIPreferences key={id} simple={simple} />;
  if (simple && billing) return <Screen><BillingPlan simple /></Screen>;
  if (view === "data" || view === "withdraw") return <MyData key={view} id={id} simple={simple}
    withdraw={view === "withdraw"} onWithdraw={() => setView("withdraw")}
    onSaved={() => model.finishWithdrawal(id)} />;
    const title = view === "settings" ? easy.settings
      : view === "general" ? t.settings.general
      : view === "account" ? t.security.title : t.security.deviceOptions;
    const description = view === "settings" ? t.settings.description
      : view === "general" ? t.settings.generalHint : undefined;
    if (!simple) return <Screen>
      {dialog}
      <View style={settingsStyles.heading}>
        <Text accessibilityRole="header" style={styles.title}>{title}</Text>
        {description && <Text style={styles.muted}>{description}</Text>}
      </View>
      {!!error && <Notice text={error} alert />}
      {view === "settings" ? <>
        <BillingPlan key={id} />
        {status.stage === "ready" && <View style={settingsStyles.group}>
          <Text accessibilityRole="header" style={styles.header}>{t.profile}</Text>
          <View style={[styles.panel, settingsStyles.list]}>
            <SettingRow icon="account" title={t.profileForm.edit} detail={t.settings.profileHint} onPress={() => setEdit("profile")} />
            {status.plan_status !== "needs_screening" && <>
              <SettingRow divided icon="heart" tone="water" title={t.settings.screening} detail={t.settings.screeningHint} onPress={() => setEdit("screening")} />
              {status.screening && <Notice text={status.screening.advice} alert={status.plan_status === "stopped"} />}
            </>}
            {canChangeGoal && <SettingRow divided icon="workout" title={goalLabels.title} onPress={() => setView("goal")}
              detail={status.starting_goal ? goalLabels[status.starting_goal] : t.startingGoal.unset} />}
          </View>
        </View>}
        <View style={settingsStyles.group}>
          <Text accessibilityRole="header" style={styles.header}>{t.settings.preferences}</Text>
          <View style={[styles.panel, settingsStyles.list]}>
            <SettingRow icon="system" title={t.settings.general} detail={t.settings.generalHint}
              onPress={() => setView("general")} />
            {status.stage === "ready" && <SettingRow divided icon="bell" tone="water" title={t.settings.reminders.title}
              detail={t.settings.reminders.workout} onPress={() => router.push("/notifications")} />}
          </View>
        </View>
        <View style={settingsStyles.group}>
          <Text accessibilityRole="header" style={styles.header}>{t.settings.account}</Text>
          <View style={[styles.panel, settingsStyles.list]}>
            <SettingRow icon="eye" title={t.security.deviceOptions} onPress={() => setView("device")} />
            <SettingRow divided icon="journal" tone="water" title={t.myData.title} onPress={() => setView("data")} />
            <SettingRow divided icon="close" tone="danger" title={t.logout} detail={t.settings.logoutHint} onPress={confirmSignOut} disabled={busy} />
          </View>
        </View>
        {publicDocUrl("privacy", locale, docUrls) && <View style={settingsStyles.group}>
          <Text accessibilityRole="header" style={styles.header}>{t.settings.help}</Text>
          <View style={[styles.panel, settingsStyles.list]}>
            {helpDocs.map((doc, index) => (
              <SettingRow key={doc.key} divided={index > 0} title={doc.title} onPress={() => openPublicDoc(doc.key)} />
            ))}
          </View>
        </View>}
      </> : view === "general" ? <View style={settingsStyles.group}>
        <View style={[styles.panel, settingsStyles.list]}>
          <SettingRow icon="system" title={t.entry.changeMode} detail={status.recommended_ui_mode === "simple" ? t.entry.recommendedSimple : t.entry.standard}
            onPress={() => changeMode(id)} disabled={busy} />
          <View style={[settingsStyles.item, settingsStyles.separator]}>
            <View style={[settingsStyles.itemIcon, settingsStyles.itemIconWater]}>
              <Icon name="globe" size={18} color={model.theme.waterStrong} />
            </View>
            <Text style={[settingsStyles.itemTitle, settingsStyles.itemCopy]}>{t.settings.language}</Text>
            <LanguageSwitch />
          </View>
          <AppearanceSettings />
          {status.stage === "ready" && <>
            <RescuePreference />
            <SettingRow divided icon="coach" tone="water" title={t.memory.title} onPress={() => setView("memory")} />
          </>}
          {status.stage !== "verify_email" && (
            <SettingRow divided icon="coach" title={t.settings.ai} onPress={() => setView("ai")} />
          )}
        </View>
      </View> : view === "device" && <View style={[styles.panel, settingsStyles.list]}>
        <SettingRow icon="eye" title={lock.enabled ? t.security.disableBiometrics : t.security.enableBiometrics}
          onPress={async () => { setError(await lock.toggle()); }} disabled={busy} />
        {!managed && <SettingRow divided icon="trash" tone="danger" title={t.security.deleteAccount}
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
      { title: easy.billing.title, open: () => setBilling(true) },
      { title: t.myData.title, open: () => setView("data") },
      ...(status.stage !== "verify_email" ? [{ title: easy.ai.title, open: () => setView("ai") }] : []),
      ...(status.stage === "ready" ? [{ title: t.settings.reminders.title, open: () => router.push("/notifications") },
        { title: easy.memory.title, open: () => setView("memory") }] : []),
      ...(canChangeGoal ? [{ title: goalLabels.title, open: () => setView("goal") }] : []),
      { title: t.entry.changeMode, open: () => changeMode(id) },
      { title: t.security.title, open: () => setView("account") },
      ...(publicDocUrl("privacy", locale, docUrls) ? helpDocs.map(doc => ({ title: doc.title, open: () => openPublicDoc(doc.key) })) : []),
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
      <SimpleSettings key={view} title={title} choices={choices} busy={busy} />
    </Screen>;
}

// nnkienn: quản lý lựa chọn AI bên thứ ba trên mobile, dùng chung copy và tuân thủ chế độ Đơn giản
function AIPreferences({ simple }: { simple: boolean }) {
  const { t, easy } = useLanguage();
  const styles = useFitStyles();
  const [confirm, dialog] = useConfirmDialog();
  const [preference, setPreference] = useState<components["schemas"]["AIPreference"]>();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const body = simple ? styles.simpleBody : styles.body;
  const labels = simple ? easy.ai : {
    title: t.settings.ai,
    notice: t.settings.aiNotice,
    unavailable: t.settings.aiUnavailable,
    local: t.settings.aiLocal,
    allow: t.settings.aiAllow,
    unselected: t.settings.aiUnselected,
    saved: t.settings.aiSaved,
    confirmLocal: t.settings.aiConfirmLocal,
    confirmAllow: t.settings.aiConfirmAllow,
  };

  // nnkienn: tải lựa chọn và phiên bản thông báo hiện hành từ backend
  const load = useCallback(async (signal?: AbortSignal) => {
    setError("");
    setPreference(undefined);
    try {
      const result = apiData(await nativeApi.GET("/profiles/me/ai-preferences", { signal }));
      if (!signal?.aborted) setPreference(result);
    } catch (failure) {
      if (!signal?.aborted) setError(nativeError(failure, t));
    }
  }, [t]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  // nnkienn: xác nhận ở chế độ Đơn giản rồi lưu đúng phiên bản thông báo đã đọc
  async function save(allowed: boolean) {
    if (!preference?.notice || busy) return;
    if (simple) {
      const prompt = allowed
        ? labels.confirmAllow.replace("{provider}", () => preference.provider ?? "")
        : labels.confirmLocal;
      if (await confirm({
        title: prompt,
        actionLabel: allowed ? labels.allow : labels.local,
        cancelLabel: t.security.cancel,
        large: true,
      }) !== "confirmed") return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      setPreference(apiData(await nativeApi.PUT("/profiles/me/ai-preferences", {
        body: { notice: preference.notice, allowed },
      })));
      // nnkienn: xoá đoạn chat đang giữ trên máy nếu người dùng tắt đồng ý AI ngoài
      if (!allowed) clearSessionUiState();
      setMessage(labels.saved);
    } catch (failure) {
      setError(nativeError(failure, t));
    } finally {
      setBusy(false);
    }
  }

  const statusText = preference?.allowed === true ? labels.allow
    : preference?.allowed === false ? labels.local : labels.unselected;

  return <Screen>
    {dialog}
    <View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.title}>{labels.title}</Text>
      {preference?.provider && preference.notice ? <>
        <Text style={body}>{labels.notice.replace("{provider}", () => preference.provider ?? "")}</Text>
        <Notice text={statusText} large={simple} />
        {!error && <>
          <Button title={labels.local} large={simple}
            variant={preference.allowed === false ? "primary" : "secondary"}
            disabled={busy || preference.allowed === false}
            onPress={() => { void save(false); }} />
          <Button title={labels.allow} large={simple}
            variant={preference.allowed === true ? "primary" : "secondary"}
            disabled={busy || preference.allowed === true}
            onPress={() => { void save(true); }} />
        </>}
      </> : !error && <Notice text={preference ? labels.unavailable : t.loading} large={simple} />}
      {!!message && <Notice text={message} large={simple} />}
      {!!error && <>
        <Notice text={error} alert large={simple} />
        <Button title={t.retry} variant="secondary" large={simple} onPress={() => { void load(); }} />
      </>}
    </View>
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
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const body = simple ? styles.simpleBody : styles.body;
  const factor = Boolean(methods?.two_factor_enabled);
  const reauthProviders = methods?.reauth_providers ?? [];

  useEffect(() => {
    if (!withdraw) return;
    const controller = new AbortController();
    const { signal } = controller;
    void nativeApi.GET("/auth/methods", { signal }).then(apiData).then(stored => {
      if (!signal.aborted) setMethods(stored);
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
      // nnkienn: xoá ngay đoạn chat trên thiết bị sau khi rút đồng ý xử lý dữ liệu
      clearSessionUiState();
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
    ...reauthProviders.map(provider => ({
      title: t.security.continueWith + " " + t.security[provider], open: () => submit(provider), disabled: false,
    })),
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
        {!methods ? !error && <Notice text={t.loading} large={simple} /> : (methods.can_reauthenticate === false || !actions.length)
          ? <Notice text={copy.unavailable} large={simple} />
          : simple && actions.length > 1 ? <SimpleSettings title={copy.withdraw} choices={actions} busy={busy || (factor && code.trim().length < 6)} />
          : actions.map(item => <Button key={item.title} title={item.title} large={simple}
              disabled={busy || ((methods.managed || factor) && code.trim().length < 6) ||
                item.disabled} onPress={item.open} />)}
      </>}
    </View>
  </Screen>;
}

// nnkienn: xem gói tại cài đặt hoặc ngay trong hộp thoại đang hết lượt
export function BillingPlan({ simple = false }: { simple?: boolean }) {
  const { t, easy, locale } = useLanguage();
  const copy = t.billing;
  const labels = simple ? easy.billing : copy;
  const styles = useFitStyles();
  const body = simple ? styles.simpleBody : styles.body;
  const [confirm, dialog] = useConfirmDialog();
  const [data, setData] = useState<components["schemas"]["BillingPlan"]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [attempt, setAttempt] = useState(0);
  const { state: queue, refresh } = useNutritionQueue();

  useEffect(() => {
    if (data?.quota.photos.remaining && queue.profile && resumeQueuedPhotos(queue.profile)) void refresh();
  }, [data, queue.profile, refresh]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setError("");
    void nativeApi.GET("/billing/plan", { signal }).then(apiData).then(plan => {
      if (!signal.aborted) setData(plan);
    }).catch(failure => { if (!signal.aborted) setError(nativeError(failure, t)); });
    return () => controller.abort();
  }, [attempt, t]);

  // nnkienn: xác nhận một lần và hiển thị ngay hạn mới
  async function trial() {
    if (busy || await confirm({ title: copy.confirm, detail: copy.trialHint, large: simple,
      cancelLabel: t.security.cancel, actionLabel: copy.trial }) !== "confirmed") return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setData(apiData(await nativeApi.POST("/billing/trial")));
    } catch (failure) {
      if (failure instanceof FitApiError && failure.status === 409) setAttempt(n => n + 1);
      else setError(nativeError(failure, t));
    } finally {
      setBusy(false);
    }
  }

  // nnkienn: chia sẻ liên kết qua bảng chia sẻ hệ thống
  async function share() {
    if (!data) return;
    setError("");
    setNotice("");
    try {
      const result = await Share.share({ message: data.invite_url });
      if (result.action === Share.sharedAction && queue.profile) {
        void nativeApiForProfile(queue.profile).POST("/profiles/{profile_id}/events", {
          params: { path: { profile_id: queue.profile } }, body: { kind: "invite_sent" },
        }).catch(() => undefined);
      }
    } catch (failure) {
      setError(nativeError(failure, t));
    }
  }

  const actions = [
    ...(data?.trial_available ? [{ title: copy.trial, open: trial }] : []),
    { title: copy.upgrade, open: () => setNotice(copy.soon) },
    { title: copy.share, open: share },
  ];
  return <View style={styles.panel}>
    {dialog}
    <Text accessibilityRole="header" style={simple ? styles.title : styles.header}>{labels.title}{data && " · " + copy[data.plan]}</Text>
    {data ? <>
      {data.plan === "pro" && data.pro_until && <Text style={body}>{copy.until} {new Date(data.pro_until)
        .toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" })}</Text>}
      <Text style={body}>{labels.remaining}</Text>
      {(["photos", "coach", "estimates"] as const).map(key => <View key={key}
        style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Text style={[body, { flex: 1 }]}>{labels[key]}</Text>
        <Text style={body}>{data.quota[key].remaining}/{data.quota[key].limit}</Text>
      </View>)}
      <Text style={simple ? body : styles.header}>{copy.invite} · {copy.rewards} {data.rewarded_invites}/{data.max_invites}</Text>
      <Text style={body}>{copy.inviteHint}</Text>
      <Text selectable style={body}>{data.invite_url}</Text>
      {simple ? <SimpleSettings title={labels.title} choices={actions} busy={busy} />
        : actions.map(action => <Button key={action.title} title={action.title} disabled={busy}
            variant={action.title === copy.trial ? "primary" : "secondary"} onPress={action.open} />)}
    </> : !error && <Notice text={t.loading} large={simple} />}
    {!!notice && <Notice text={notice} large={simple} />}
    {!!error && <Notice text={error} large={simple} alert />}
    {!data && !!error && <Button title={t.retry} large={simple} onPress={() => setAttempt(n => n + 1)} />}
  </View>;
}

// nnkienn: giữ nguyên bữa đang nhập hoặc tin nhắn khi xem gói
export function QuotaNotice() {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  return open ? <BillingPlan /> : <>
    <Notice text={t.billing.exhausted} alert />
    <Button title={t.billing.view} variant="secondary" onPress={() => setOpen(true)} />
  </>;
}
