import type { ComponentRef, ReactNode, Ref } from "react";
import { useContext, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Animated, Easing, Image, type ImageSourcePropType, type ImageStyle, Pressable, type PressableProps, ScrollView, StyleSheet, View, type ScrollViewProps, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ControlDisabledContext, fitDisplayFont, Text } from "@/components/ui/typography";
import { useReduceMotion } from "@/components/a11y/system";
import type { FitTheme } from "@nyxara-fit/shared";
import { useFitAppearance } from "./appearance";

// nnkienn: dải Bình minh dùng cùng màu với giao diện sáng và tối
export function dawnGradient(theme: FitTheme): ViewStyle {
  return { backgroundColor: theme.dawnMid,
    backgroundImage: `linear-gradient(135deg, ${theme.dawnFrom}, ${theme.dawnMid} 45%, ${theme.dawnTo})` };
}

// nnkienn: gradient chung cho nút ghi nhanh và tiến độ năng lượng
export function energyGradient(theme: FitTheme): ViewStyle {
  return { backgroundColor: theme.primaryBright,
    backgroundImage: `linear-gradient(135deg, ${theme.primaryBright}, ${theme.pink})` };
}

// nnkienn: nền, chữ và điều khiển chung đổi theo chủ đề đang chọn
const createStyles = (theme: FitTheme, dark: boolean) => StyleSheet.create({
  background: { backgroundColor: theme.background },
  page: { padding: 16, gap: 16, width: "100%", maxWidth: 760, alignSelf: "center" },
  compactPage: { padding: 12 },
  panel: {
    padding: theme.gap, gap: 13, backgroundColor: theme.surface,
    borderRadius: theme.radius, borderWidth: 1, borderColor: theme.surfaceBorder,
    boxShadow: dark ? "none" : `0 10px 24px -18px ${theme.ink}40`,
  },
  title: { fontFamily: fitDisplayFont, fontSize: 32, lineHeight: 37, fontWeight: "700", letterSpacing: -.64, color: theme.text },
  header: { fontFamily: fitDisplayFont, fontSize: 20, lineHeight: 23, fontWeight: "600", letterSpacing: -.4, color: theme.text },
  body: { fontSize: 16, lineHeight: 23, color: theme.text },
  muted: { fontSize: 15, lineHeight: 22, color: theme.muted },
  button: { minHeight: theme.buttonHeight,
    flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  iconButton: { width: theme.buttonIconSize, minHeight: theme.buttonIconSize, padding: 0,
    justifyContent: "center", alignItems: "center", borderRadius: theme.buttonIconSize / 2,
    backgroundColor: theme.surface, boxShadow: dark ? "none" : `0 1px 2px ${theme.ink}14` },
  buttonText: { fontSize: 16, fontWeight: "600", textAlign: "center", flexShrink: 1 },
  primary: { backgroundColor: theme.primary, boxShadow: dark ? "none" : `0 10px 24px -14px ${theme.primary}59` },
  primaryPressed: { backgroundColor: theme.primaryPressed, boxShadow: "none" },
  primaryText: { color: theme.primaryText },
  control: { borderRadius: theme.buttonRadius, minWidth: theme.buttonIconSize, minHeight: theme.buttonIconSize },
  controlFocus: { outlineColor: dark ? theme.onBrand : theme.primaryBright, outlineWidth: 3, outlineOffset: 2, outlineStyle: "solid" },
  controlSelected: { backgroundColor: theme.accent, borderWidth: 1.5, borderColor: theme.primary },
  controlDisabled: { backgroundColor: theme.disabled, backgroundImage: "none", borderColor: theme.disabled, boxShadow: "none" },
  secondary: { backgroundColor: theme.surface, borderWidth: 1.5, borderColor: theme.text },
  secondaryPressed: { backgroundColor: theme.soft },
  secondaryText: { color: theme.text },
  destructive: { backgroundColor: theme.surface, borderWidth: 1.5, borderColor: theme.danger },
  destructivePressed: { backgroundColor: theme.dangerPressed },
  destructiveText: { color: theme.danger },
  water: { backgroundColor: theme.water },
  waterPressed: { backgroundColor: theme.waterStrong },
  waterText: { color: dark ? theme.background : theme.onBrand },
  providerIcon: { width: 24, height: 24, backgroundColor: theme.onBrand, borderRadius: 5 },
  input: {
    minHeight: 48, color: theme.text, backgroundColor: theme.surface, fontSize: 16,
    borderWidth: 1.5, borderColor: theme.inputBorder, borderRadius: 16, paddingHorizontal: 12,
  },
  notice: { padding: 14, backgroundColor: theme.soft, borderRadius: 12 },
  danger: { backgroundColor: theme.dangerSurface },
  dangerText: { color: theme.danger },
  welcome: { padding: 24, paddingVertical: 28, gap: 10, ...dawnGradient(theme), borderRadius: theme.radius },
  welcomeTitle: { fontFamily: fitDisplayFont, color: theme.text, fontSize: 35, fontWeight: "700", letterSpacing: -.7 },
  simpleBody: { color: theme.text, fontSize: 27, lineHeight: 36 },
  simpleInput: { fontSize: 27, minHeight: 56, borderColor: theme.inputBorder },
  large: { minHeight: theme.buttonLargeHeight, paddingVertical: 8 },
  largePrimary: { backgroundColor: theme.primaryStrong },
  largePrimaryPressed: { backgroundColor: dark ? theme.primary : theme.primaryStrong },
  largeText: { fontSize: 27, textAlign: "center" },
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
export function Screen({ children, compact = false, tabbed = false, ref, style, refreshControl }: {
  children: ReactNode; compact?: boolean; tabbed?: boolean; ref?: Ref<ComponentRef<typeof ScrollView>>; style?: StyleProp<ViewStyle>; refreshControl?: ScrollViewProps["refreshControl"];
}) {
  const styles = useFitStyles();
  const { bottom, left, right } = useSafeAreaInsets();
  return <ScrollView ref={ref} style={[styles.background, style]} refreshControl={refreshControl}
    contentContainerStyle={[styles.page, compact && styles.compactPage, { paddingLeft: (compact ? 12 : 16) + left,
      paddingRight: (compact ? 12 : 16) + right, paddingBottom: tabbed ? 16 : 16 + bottom }]}
    bounces={!!refreshControl || !compact} overScrollMode={compact && !refreshControl ? "never" : "auto"} keyboardShouldPersistTaps="handled">{children}</ScrollView>;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

// nnkienn: dùng chung phản hồi chạm và trạng thái vô hiệu hóa cho mọi nút native
export function ButtonSurface({ style, pressedStyle, scaleOnPress = true, accessibilityRole = "button", accessibilityState,
  disabled = accessibilityState?.disabled, onFocus, onBlur, onPressIn, onPressOut, children, ...props }:
  Omit<PressableProps, "style"> & { style?: StyleProp<ViewStyle>; pressedStyle?: StyleProp<ViewStyle>; scaleOnPress?: boolean }) {
  const styles = useFitStyles();
  const reduceMotion = useReduceMotion();
  const [focused, setFocused] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [scale] = useState(() => new Animated.Value(1));
  const animate = scaleOnPress && !reduceMotion;

  useEffect(() => {
    if (disabled || !animate) scale.setValue(1);
    if (disabled) setPressed(false);
  }, [animate, disabled, scale]);

  // nnkienn: giữ phản hồi màu khi người dùng tắt chuyển động
  function reactToPress(down: boolean) {
    setPressed(down);
    if (animate && !disabled) Animated.timing(scale, {
      toValue: down ? .97 : 1, duration: 120, easing: Easing.out(Easing.cubic), useNativeDriver: true, isInteraction: false,
    }).start();
  }

  return <ControlDisabledContext.Provider value={!!disabled}>
    <AnimatedPressable {...props} accessibilityRole={accessibilityRole}
      accessibilityState={{ ...accessibilityState, disabled: !!disabled }} disabled={disabled}
      onFocus={event => { setFocused(true); onFocus?.(event); }}
      onBlur={event => { setFocused(false); onBlur?.(event); }}
      onPressIn={event => { reactToPress(true); onPressIn?.(event); }}
      onPressOut={event => { reactToPress(false); onPressOut?.(event); }}
      style={[styles.control, style, focused && !disabled && styles.controlFocus,
        disabled ? styles.controlDisabled : pressed && (pressedStyle ?? styles.secondaryPressed),
        animate && { transform: [{ scale }] }]}>
      {children}
    </AnimatedPressable>
  </ControlDisabledContext.Provider>;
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
  close: require("../../../assets/icons/close.png"),
  check: require("../../../assets/icons/check.png"),
  trash: require("../../../assets/icons/trash.png"),
} as const;
export type IconName = keyof typeof icons;

// nnkienn: biểu tượng nét dùng chung bộ hình với web, đổi màu bằng tintColor
export function Icon({ name, size = 22, color, style }: { name: IconName; size?: number; color: string; style?: StyleProp<ImageStyle> }) {
  const { theme } = useFitAppearance();
  const disabled = useContext(ControlDisabledContext);
  return <Image source={icons[name]} accessible={false} importantForAccessibility="no"
    style={[{ width: size, height: size, tintColor: disabled ? theme.muted : color }, style]} />;
}

// nnkienn: nút native giữ nguyên nhãn trong lúc gửi và áp dụng kích thước Đơn giản
export function Button({ title, accessibilityLabel = title, onPress, disabled = false, busy = false,
  variant = "primary", large = false, minimumHeight, icon, leadingIcon, style, scaleOnPress, testID }: {
  title: string; accessibilityLabel?: string; onPress: () => void; disabled?: boolean; busy?: boolean;
  variant?: "primary" | "secondary" | "destructive" | "water"; large?: boolean; minimumHeight?: number;
  icon?: ImageSourcePropType; leadingIcon?: IconName; style?: StyleProp<ViewStyle>; scaleOnPress?: boolean; testID?: string;
}) {
  const styles = useFitStyles();
  const { theme } = useFitAppearance();
  const largePrimary = large && variant === "primary";
  return <ButtonSurface disabled={disabled || busy} onPress={onPress} accessibilityLabel={accessibilityLabel}
    accessibilityState={busy ? { busy } : undefined} scaleOnPress={scaleOnPress} testID={testID}
    style={[styles.button, styles[variant], large && styles.large, largePrimary && styles.largePrimary,
      minimumHeight != null && { minHeight: minimumHeight }, style]}
    pressedStyle={largePrimary ? styles.largePrimaryPressed : styles[`${variant}Pressed`]}>
    {busy ? <ActivityIndicator size={16} color={theme.muted} accessible={false} />
      : icon ? <Image source={icon} style={styles.providerIcon} accessible={false} importantForAccessibility="no" />
      : leadingIcon && <Icon name={leadingIcon} size={18} color={styles[`${variant}Text`].color} />}
    <Text style={[styles.buttonText, large && styles.largeText, styles[`${variant}Text`]]}>{title}</Text>
  </ButtonSurface>;
}

// nnkienn: trạng thái và lỗi đọc được bằng VoiceOver hoặc TalkBack
export function Notice({ text, alert = false, large = false }: { text: string; alert?: boolean; large?: boolean }) {
  const styles = useFitStyles();
  return <View style={[styles.notice, alert && styles.danger]} accessibilityRole={alert ? "alert" : undefined}>
    <Text accessibilityLiveRegion={alert ? "assertive" : "polite"}
      style={[large ? styles.simpleBody : styles.body, alert && !large && styles.dangerText]}>{text}</Text>
  </View>;
}
