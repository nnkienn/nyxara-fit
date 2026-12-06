import type { ReactNode } from "react";
import { Image, type ImageSourcePropType, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/typography";
import { theme } from "@nyxara-fit/shared";

export const styles = StyleSheet.create({
  background: { backgroundColor: theme.background },
  page: { padding: 18, gap: 16, paddingBottom: 40 },
  compactPage: { padding: 12, paddingBottom: 12 },
  panel: {
    padding: theme.gap, gap: 13, backgroundColor: theme.surface,
    borderColor: theme.border, borderWidth: 1, borderRadius: theme.radius,
  },
  title: { fontSize: 28, fontWeight: "800", color: theme.text },
  header: { fontSize: 19, fontWeight: "700", color: theme.text },
  body: { fontSize: 16, lineHeight: 23, color: theme.text },
  muted: { fontSize: 15, lineHeight: 22, color: theme.muted },
  button: { minHeight: 48, backgroundColor: theme.primary, borderRadius: 10, justifyContent: "center", alignItems: "center", paddingHorizontal: 14 },
  buttonText: { color: theme.primaryText, fontSize: 16, fontWeight: "700" },
  pill: { borderRadius: 999, minHeight: 50 },
  pressed: { opacity: .83 },
  inactive: { opacity: 0.65 },
  secondary: { backgroundColor: theme.soft },
  providerButton: { flexDirection: "row", gap: 8, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border },
  providerIcon: { width: 30, height: 30 },
  providerText: { color: theme.text, flexShrink: 1 },
  secondaryText: { color: theme.primary },
  input: {
    minHeight: 48, color: theme.text, backgroundColor: theme.surface, fontSize: 16,
    borderWidth: 1, borderColor: theme.inputBorder, borderRadius: 10, paddingHorizontal: 12,
  },
  notice: { padding: 14, backgroundColor: theme.soft, borderRadius: 12 },
  danger: { backgroundColor: theme.dangerSurface },
  dangerText: { color: theme.danger },
  welcome: { padding: 24, paddingVertical: 28, gap: 10, backgroundColor: theme.soft, borderRadius: 22 },
  welcomeTitle: { color: theme.text, fontSize: 35, fontWeight: "800", letterSpacing: -1.3 },
  welcomeAccent: { color: theme.primary },
  simpleBody: { color: theme.text, fontSize: 27, lineHeight: 36 },
  simpleInput: { fontSize: 27, minHeight: 56, borderColor: theme.inputBorder },
  large: { minHeight: 56, paddingVertical: 8 },
  largePrimary: { backgroundColor: theme.primaryStrong },
  largeText: { fontSize: 27, textAlign: "center" },
  largeSecondaryText: { color: theme.text },
  row: { gap: 5 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, paddingBottom: 10 },
  link: { color: theme.primary, textDecorationLine: "underline", fontSize: 16, fontWeight: "700" },
});

// nnkienn: bố cục cuộn được để không cắt chữ hay nút trên màn hình nhỏ
export function Screen({ children, compact = false }: { children: ReactNode; compact?: boolean }) {
  return <ScrollView style={styles.background} contentContainerStyle={[styles.page, compact && styles.compactPage]}
    bounces={!compact} overScrollMode={compact ? "never" : "auto"} keyboardShouldPersistTaps="handled">{children}</ScrollView>;
}

// nnkienn: nút native có nhãn rõ và vùng bấm đủ rộng
export function Button({ title, onPress, disabled = false, secondary = false, large = false, icon, pill = false }: {
  title: string; onPress: () => void; disabled?: boolean; secondary?: boolean; large?: boolean; icon?: ImageSourcePropType; pill?: boolean;
}) {
  return <Pressable
    accessibilityRole="button"
    accessibilityState={{ disabled }}
    disabled={disabled}
    onPress={onPress}
    style={({ pressed }) => [styles.button, pill && styles.pill, large && styles.large,
      large && !secondary && styles.largePrimary, secondary && styles.secondary, !!icon && styles.providerButton,
      pressed && pill && styles.pressed, disabled && styles.inactive]}>
    {!!icon && <Image source={icon} style={styles.providerIcon} accessible={false} />}
    <Text style={[styles.buttonText, large && styles.largeText,
      secondary && (large ? styles.largeSecondaryText : styles.secondaryText), !!icon && styles.providerText]}>{title}</Text>
  </Pressable>;
}

// nnkienn: trạng thái và lỗi đọc được bằng VoiceOver hoặc TalkBack
export function Notice({ text, alert = false, large = false }: { text: string; alert?: boolean; large?: boolean }) {
  return <View style={[styles.notice, alert && styles.danger]} accessibilityRole={alert ? "alert" : undefined}>
    <Text accessibilityLiveRegion={alert ? "assertive" : "polite"}
      style={[large ? styles.simpleBody : styles.body, alert && styles.dangerText]}>{text}</Text>
  </View>;
}
