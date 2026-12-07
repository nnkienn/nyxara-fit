import type { ComponentRef, ReactNode, Ref } from "react";
import { Image, type ImageSourcePropType, Pressable, type PressableProps, ScrollView, StyleSheet, View, type ScrollViewProps, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/ui/typography";
import type { FitTheme } from "@nyxara-fit/shared";
import { useThemeStyle } from "./appearance";

// nnkienn: nền, chữ và điều khiển chung đổi theo chủ đề đang chọn
const createStyles = (theme: FitTheme) => StyleSheet.create({
  background: { backgroundColor: theme.background },
  page: { padding: 16, gap: 16, width: "100%", maxWidth: 760, alignSelf: "center" },
  compactPage: { padding: 12 },
  panel: {
    padding: theme.gap, gap: 13, backgroundColor: theme.surface,
    borderRadius: theme.radius, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.surfaceBorder, boxShadow: "0 3px 10px #0d172112",
  },
  title: { fontSize: 28, fontWeight: "800", color: theme.text },
  header: { fontSize: 19, fontWeight: "700", color: theme.text },
  body: { fontSize: 16, lineHeight: 23, color: theme.text },
  muted: { fontSize: 15, lineHeight: 22, color: theme.muted },
  button: { minHeight: theme.buttonHeight, borderWidth: 1,
    flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  iconButton: { width: theme.buttonIconSize, minHeight: theme.buttonIconSize, padding: 0, borderWidth: 1, borderColor: "transparent",
    justifyContent: "center", alignItems: "center" },
  buttonText: { fontSize: 16, fontWeight: "700", textAlign: "center", flexShrink: 1 },
  primary: { backgroundColor: theme.primary, borderColor: theme.primary, boxShadow: "0 1px 2px #0d172126" },
  primaryPressed: { backgroundColor: theme.primaryPressed, borderColor: theme.primaryPressed, boxShadow: "none" },
  primaryText: { color: theme.primaryText },
  control: { borderRadius: theme.buttonRadius },
  controlSelected: { backgroundColor: theme.soft, borderBottomWidth: 2, borderBottomColor: theme.primary },
  controlDisabled: { opacity: .55, boxShadow: "none" },
  secondary: { backgroundColor: theme.raised, borderColor: theme.inputBorder },
  secondaryPressed: { backgroundColor: theme.soft },
  secondaryText: { color: theme.primaryStrong },
  destructive: { backgroundColor: theme.dangerSurface, borderColor: theme.danger },
  destructivePressed: { backgroundColor: theme.dangerPressed },
  destructiveText: { color: theme.danger },
  providerIcon: { width: 24, height: 24, backgroundColor: "#fff", borderRadius: 5 },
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
  large: { minHeight: theme.buttonLargeHeight, paddingVertical: 8 },
  largeText: { fontSize: 27, textAlign: "center" },
  largeSecondaryText: { color: theme.text },
  row: { gap: 5 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, paddingBottom: 10 },
  link: { color: theme.primary, textDecorationLine: "underline", fontSize: 16, fontWeight: "700" },
});

// nnkienn: tái sử dụng cùng bộ kiểu native ở các màn đăng nhập, tập và dinh dưỡng
export function useFitStyles() {
  return useThemeStyle(createStyles);
}

// nnkienn: bố cục cuộn được để không cắt chữ hay nút trên màn hình nhỏ
export function Screen({ children, compact = false, ref, style, refreshControl }: {
  children: ReactNode; compact?: boolean; ref?: Ref<ComponentRef<typeof ScrollView>>; style?: StyleProp<ViewStyle>; refreshControl?: ScrollViewProps["refreshControl"];
}) {
  const styles = useFitStyles();
  const { bottom } = useSafeAreaInsets();
  return <ScrollView ref={ref} style={[styles.background, style]} refreshControl={refreshControl}
    contentContainerStyle={[styles.page, compact && styles.compactPage, !compact && { paddingBottom: 16 + bottom }]}
    bounces={!!refreshControl || !compact} overScrollMode={compact && !refreshControl ? "never" : "auto"} keyboardShouldPersistTaps="handled">{children}</ScrollView>;
}

// nnkienn: dùng chung phản hồi chạm và trạng thái vô hiệu hóa cho mọi nút native
export function ButtonSurface({ style, pressedStyle, accessibilityRole = "button", accessibilityState, disabled = accessibilityState?.disabled, ...props }:
  Omit<PressableProps, "style"> & { style?: StyleProp<ViewStyle>; pressedStyle?: StyleProp<ViewStyle> }) {
  const styles = useFitStyles();
  return <Pressable {...props} accessibilityRole={accessibilityRole}
    accessibilityState={{ ...accessibilityState, disabled: !!disabled }} disabled={disabled}
    style={({ pressed }) => [styles.control, style,
      disabled ? styles.controlDisabled : pressed && (pressedStyle ?? styles.secondaryPressed)]} />;
}

// nnkienn: nút native có nhãn rõ và vùng bấm đủ rộng
export function Button({ title, onPress, disabled = false, variant = "primary", large = false, icon }: {
  title: string; onPress: () => void; disabled?: boolean; variant?: "primary" | "secondary" | "destructive";
  large?: boolean; icon?: ImageSourcePropType;
}) {
  const styles = useFitStyles();
  return <ButtonSurface disabled={disabled} onPress={onPress} accessibilityLabel={title}
    style={[styles.button, styles[variant], large && styles.large]}
    pressedStyle={styles[`${variant}Pressed`]}>
    {!!icon && <Image source={icon} style={styles.providerIcon} accessible={false} importantForAccessibility="no" />}
    <Text style={[styles.buttonText, large && styles.largeText,
      styles[`${variant}Text`], large && variant === "secondary" && styles.largeSecondaryText]}>{title}</Text>
  </ButtonSurface>;
}

// nnkienn: trạng thái và lỗi đọc được bằng VoiceOver hoặc TalkBack
export function Notice({ text, alert = false, large = false }: { text: string; alert?: boolean; large?: boolean }) {
  const styles = useFitStyles();
  return <View style={[styles.notice, alert && styles.danger]} accessibilityRole={alert ? "alert" : undefined}>
    <Text accessibilityLiveRegion={alert ? "assertive" : "polite"}
      style={[large ? styles.simpleBody : styles.body, alert && styles.dangerText]}>{text}</Text>
  </View>;
}
