import { LanguageSwitch,useLanguage } from "@/components/localization/language";
import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { Text } from "@/components/ui/typography";
import { languageNames } from "@nyxara-fit/shared";
import { useFitAppearance,useThemeStyle } from "@/components/ui/appearance";
import { ButtonSurface,Button,Icon,Notice,Screen,useFitStyles } from "@/components/ui/primitives";
import { AppearanceSettings } from "@/components/ui/appearance-settings";


import type { useHome } from "../hooks/use-home";
import { createSettingsStyles } from "./home-styles";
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
            <SettingRow title={t.security.deviceOptions} onPress={() => setView("device")} />
            <SettingRow divided title={t.logout} detail={t.settings.logoutHint} onPress={confirmSignOut} disabled={busy} />
          </View>
        </View>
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
      <SimpleSettings key={view} title={title} choices={choices} busy={busy} />
    </Screen>;
}

// nnkienn: hiện các mục cài đặt thành lựa chọn, giữ một nút thao tác và Quay lại trên thanh đầu
function SimpleSettings({ title, choices, busy }: {
  title: string; choices: { title: string; open: () => unknown }[]; busy: boolean;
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
    <Button title={t.coach.continue} large busy={busy} disabled={!choice} onPress={() => { void choice?.open(); }} />
  </>;
}
