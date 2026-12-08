import type { ComponentRef, ReactNode, Ref } from "react";
import { useEffect, useMemo, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Image, type ImageSourcePropType, type ImageStyle, Pressable, type PressableProps, ScrollView, StyleSheet, View, type ScrollViewProps, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/ui/typography";
import type { FitTheme } from "@nyxara-fit/shared";
import { useFitAppearance } from "./appearance";

// nnkienn: nền, chữ và điều khiển chung đổi theo chủ đề đang chọn
const createStyles = (theme: FitTheme, dark: boolean) => StyleSheet.create({
  background: { backgroundColor: theme.background },
  page: { padding: 16, gap: 16, width: "100%", maxWidth: 760, alignSelf: "center" },
  compactPage: { padding: 12 },
  panel: {
    padding: theme.gap, gap: 13, backgroundColor: theme.surface,
    borderRadius: theme.radius, borderWidth: 1, borderColor: dark ? theme.surfaceBorder : "transparent",
    boxShadow: dark ? "none" : "0 1px 2px rgba(0, 0, 0, 0.04), 0 6px 18px rgba(0, 0, 0, 0.06)",
  },
  title: { fontSize: 28, fontWeight: "800", color: theme.text },
  header: { fontSize: 19, fontWeight: "700", color: theme.text },
  body: { fontSize: 16, lineHeight: 23, color: theme.text },
  muted: { fontSize: 15, lineHeight: 22, color: theme.muted },
  button: { minHeight: theme.buttonHeight,
    flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  iconButton: { width: theme.buttonIconSize, minHeight: theme.buttonIconSize, padding: 0,
    justifyContent: "center", alignItems: "center", borderRadius: theme.buttonIconSize / 2,
    backgroundColor: theme.surface, boxShadow: "0 1px 2px rgba(0, 0, 0, 0.08)" },
  buttonText: { fontSize: 16, fontWeight: "700", textAlign: "center", flexShrink: 1 },
  primary: { backgroundColor: theme.primary, boxShadow: "0 1px 2px rgba(0, 0, 0, 0.08)" },
  primaryPressed: { backgroundColor: theme.primaryPressed, boxShadow: "none" },
  primaryText: { color: theme.primaryText },
  control: { borderRadius: theme.buttonRadius },
  controlSelected: { backgroundColor: theme.soft, borderBottomWidth: 2, borderBottomColor: theme.primary },
  controlDisabled: { opacity: .55, boxShadow: "none" },
  secondary: { backgroundColor: theme.accent },
  secondaryPressed: { backgroundColor: theme.soft },
  secondaryText: { color: theme.accentText },
  destructive: { backgroundColor: theme.dangerSurface },
  destructivePressed: { backgroundColor: theme.dangerPressed },
  destructiveText: { color: theme.danger },
  providerIcon: { width: 24, height: 24, backgroundColor: "#fff", borderRadius: 5 },
  input: {
    minHeight: 48, color: theme.text, backgroundColor: theme.surface, fontSize: 16,
    borderWidth: 1, borderColor: theme.inputBorder, borderRadius: 10, paddingHorizontal: 12,
  },
  notice: { padding: 14, backgroundColor: theme.soft, borderRadius: 12 },
  danger: { backgroundColor: theme.dangerSurface, flexDirection: "row", alignItems: "baseline", gap: 8 },
  dangerText: { color: theme.danger },
  noticeText: { flexShrink: 1 },
  dangerIcon: { color: theme.danger, fontWeight: "800", flexShrink: 0 },
  welcome: { padding: 24, paddingVertical: 28, gap: 10, backgroundColor: theme.soft, borderRadius: 22 },
  welcomeTitle: { color: theme.text, fontSize: 35, fontWeight: "800", letterSpacing: -1.3 },
  welcomeAccent: { color: theme.primary },
  simpleBody: { color: theme.text, fontSize: 27, lineHeight: 36 },
  simpleInput: { fontSize: 27, minHeight: 56, borderColor: theme.inputBorder },
  large: { minHeight: theme.buttonLargeHeight, paddingVertical: 8 },
  largePrimary: { backgroundColor: theme.primaryStrong },
  largeText: { fontSize: 27, textAlign: "center" },
  largeActionText: { color: theme.text },
  row: { gap: 5 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, paddingBottom: 10 },
  link: { color: theme.primary, textDecorationLine: "underline", fontSize: 16, fontWeight: "700" },
});

// nnkienn: tái sử dụng cùng bộ kiểu native ở các màn đăng nhập, tập và dinh dưỡng
export function useFitStyles() {
  const { theme, dark } = useFitAppearance();
  return useMemo(() => createStyles(theme, dark), [theme, dark]);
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
export function ButtonSurface({ style, pressedStyle, scaleOnPress = true, accessibilityRole = "button", accessibilityState, disabled = accessibilityState?.disabled, ...props }:
  Omit<PressableProps, "style"> & { style?: StyleProp<ViewStyle>; pressedStyle?: StyleProp<ViewStyle>; scaleOnPress?: boolean }) {
  const styles = useFitStyles();
  return <Pressable {...props} accessibilityRole={accessibilityRole}
    accessibilityState={{ ...accessibilityState, disabled: !!disabled }} disabled={disabled}
    style={({ pressed }) => [styles.control, style,
      disabled ? styles.controlDisabled : pressed && [pressedStyle ?? styles.secondaryPressed, scaleOnPress && { transform: [{ scale: .97 }] }]]} />;
}

const icons = {
  today: require("../../../../../packages/shared/assets/icons/today.png"),
  workout: require("../../../../../packages/shared/assets/icons/workout.png"),
  journal: require("../../../../../packages/shared/assets/icons/journal.png"),
  plus: require("../../../../../packages/shared/assets/icons/plus.png"),
  camera: require("../../../../../packages/shared/assets/icons/camera.png"),
  meal: require("../../../../../packages/shared/assets/icons/meal.png"),
  water: require("../../../../../packages/shared/assets/icons/water.png"),
  weight: require("../../../../../packages/shared/assets/icons/weight.png"),
  play: require("../../../../../packages/shared/assets/icons/play.png"),
  back: require("../../../../../packages/shared/assets/icons/back.png"),
  history: require("../../../../../packages/shared/assets/icons/history.png"),
  calendar: require("../../../../../packages/shared/assets/icons/calendar.png"),
  plate: require("../../../../../packages/shared/assets/icons/plate.png"),
  coach: require("../../../../../packages/shared/assets/icons/coach.png"),
  account: require("../../../../../packages/shared/assets/icons/account.png"),
} as const;
export type IconName = keyof typeof icons;

// nnkienn: biểu tượng nét dùng chung bộ hình với web, đổi màu bằng tintColor
export function Icon({ name, size = 22, color, style }: { name: IconName; size?: number; color: string; style?: StyleProp<ImageStyle> }) {
  return <Image source={icons[name]} accessible={false} importantForAccessibility="no"
    style={[{ width: size, height: size, tintColor: color }, style]} />;
}

// nnkienn: theo dõi cài đặt giảm chuyển động của hệ điều hành, mặc định tắt chuyển động khi chưa đọc được
export function useReducedMotion() {
  const [reduce, setReduce] = useState(true);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (active) setReduce(value); });
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduce);
    return () => { active = false; subscription.remove(); };
  }, []);
  return reduce;
}

// nnkienn: thẻ hiện dần và trượt lên theo thứ tự, bỏ qua khi người dùng giảm chuyển động
export function Rise({ delay = 0, style, children }: { delay?: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const reduce = useReducedMotion();
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduce) { progress.setValue(1); return; }
    const motion = Animated.timing(progress, { toValue: 1, duration: 480, delay, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    motion.start();
    return () => motion.stop();
  }, [delay, progress, reduce]);
  return <Animated.View style={[style, { opacity: progress, transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }]}>
    {children}
  </Animated.View>;
}

// nnkienn: nút native có nhãn rõ và vùng bấm đủ rộng
export function Button({ title, onPress, disabled = false, variant = "primary", large = false, icon, scaleOnPress, testID }: {
  title: string; onPress: () => void; disabled?: boolean; variant?: "primary" | "secondary" | "destructive";
  large?: boolean; icon?: ImageSourcePropType; scaleOnPress?: boolean; testID?: string;
}) {
  const styles = useFitStyles();
  const largePrimary = large && variant === "primary";
  return <ButtonSurface disabled={disabled} onPress={onPress} accessibilityLabel={title} scaleOnPress={scaleOnPress} testID={testID}
    style={[styles.button, styles[variant], large && styles.large, largePrimary && styles.largePrimary]}
    pressedStyle={largePrimary ? styles.largePrimary : styles[`${variant}Pressed`]}>
    {!!icon && <Image source={icon} style={styles.providerIcon} accessible={false} importantForAccessibility="no" />}
    {variant === "destructive" && <Text style={styles.dangerIcon} accessible={false} importantForAccessibility="no">⚠︎</Text>}
    <Text style={[styles.buttonText, large && styles.largeText,
      styles[`${variant}Text`], large && variant !== "primary" && styles.largeActionText]}>{title}</Text>
  </ButtonSurface>;
}

// nnkienn: trạng thái và lỗi đọc được bằng VoiceOver hoặc TalkBack
export function Notice({ text, alert = false, large = false }: { text: string; alert?: boolean; large?: boolean }) {
  const styles = useFitStyles();
  return <View style={[styles.notice, alert && styles.danger]} accessibilityRole={alert ? "alert" : undefined}>
    {alert && <Text style={styles.dangerIcon} accessible={false} importantForAccessibility="no">⚠︎</Text>}
    <Text accessibilityLiveRegion={alert ? "assertive" : "polite"}
      style={[large ? styles.simpleBody : styles.body, alert && styles.noticeText, alert && !large && styles.dangerText]}>{text}</Text>
  </View>;
}
