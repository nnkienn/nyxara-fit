import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { appearanceModes, type Appearance } from "@nyxara-fit/shared";
import { useLanguage } from "@/components/localization/language";
import { Text } from "@/components/ui/typography";
import { ButtonSurface, useFitStyles } from "./primitives";
import { useFitAppearance } from "./appearance";

// nnkienn: đặt chế độ và màu nhấn trong mục Trải nghiệm của cài đặt native
export function AppearanceSettings() {
  const { t } = useLanguage();
  const { value, theme, change } = useFitAppearance();
  const controls = useFitStyles();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  // nnkienn: phản hồi rõ khi thiết bị không thể ghi cấu hình
  async function select(next: Appearance) {
    setBusy(true);
    setFailed(!await change(next));
    setBusy(false);
  }

  return <View style={[styles.settings, { borderTopColor: theme.border }]}>
    <Text accessibilityRole="header" style={[styles.heading, { color: theme.text }]}>{t.settings.colors}</Text>
    <Text style={{ color: theme.muted }}>{t.settings.appearanceDevice}</Text>
    <Text style={[styles.heading, { color: theme.text }]}>{t.settings.colorMode}</Text>
    <View style={styles.row}>
      {appearanceModes.map(mode => <ButtonSurface key={mode} accessibilityRole="radio" accessibilityState={{ checked: value.mode === mode }}
        disabled={busy} onPress={() => select({ ...value, mode })}
        style={[controls.button, controls.secondary, styles.choice, value.mode === mode && controls.controlSelected]}>
        <Text style={controls.secondaryText}>{t.settings.colorModes[mode]}</Text>
      </ButtonSurface>)}
    </View>
    {failed && <Text accessibilityRole="alert" style={{ color: theme.danger }}>{t.error}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  settings: { borderTopWidth: 1, padding: 13, gap: 9 },
  heading: { fontWeight: "700", fontSize: 16 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  choice: { paddingHorizontal: 12 },
});
