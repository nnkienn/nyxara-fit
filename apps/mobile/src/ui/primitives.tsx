import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { theme } from "@nyxara-fit/shared";

export const styles = StyleSheet.create({
  background: { backgroundColor: theme.background },
  page: { padding: 18, gap: 16, paddingBottom: 40 },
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
  inactive: { opacity: 0.65 },
  secondary: { backgroundColor: theme.soft },
  secondaryText: { color: theme.primary },
  input: {
    minHeight: 48, color: theme.text, backgroundColor: theme.surface, fontSize: 16,
    borderWidth: 1, borderColor: theme.border, borderRadius: 10, paddingHorizontal: 12,
  },
  notice: { padding: 14, backgroundColor: theme.soft, borderRadius: 12 },
  danger: { backgroundColor: theme.dangerSurface },
  dangerText: { color: theme.danger },
  row: { gap: 5 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, paddingBottom: 10 },
  link: { color: theme.primary, textDecorationLine: "underline", fontSize: 16, fontWeight: "700" },
});

// nnkienn: bố cục cuộn được để không cắt chữ hay nút trên màn hình nhỏ
export function Screen({ children }: { children: ReactNode }) {
  return <ScrollView style={styles.background} contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">{children}</ScrollView>;
}

// nnkienn: nút native có nhãn rõ và vùng bấm đủ rộng
export function Button({ title, onPress, disabled = false, secondary = false }: {
  title: string; onPress: () => void; disabled?: boolean; secondary?: boolean;
}) {
  return <Pressable
    accessibilityRole="button"
    accessibilityState={{ disabled }}
    disabled={disabled}
    onPress={onPress}
    style={[styles.button, secondary && styles.secondary, disabled && styles.inactive]}>
    <Text style={[styles.buttonText, secondary && styles.secondaryText]}>{title}</Text>
  </Pressable>;
}

// nnkienn: trạng thái và lỗi đọc được bằng VoiceOver hoặc TalkBack
export function Notice({ text, alert = false }: { text: string; alert?: boolean }) {
  return <View style={[styles.notice, alert && styles.danger]} accessibilityRole={alert ? "alert" : undefined}>
    <Text accessibilityLiveRegion={alert ? "assertive" : "polite"} style={[styles.body, alert && styles.dangerText]}>{text}</Text>
  </View>;
}
