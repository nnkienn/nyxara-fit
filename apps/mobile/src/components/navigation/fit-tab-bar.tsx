import { selectionAsync } from "expo-haptics";
import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, DeviceEventEmitter, Easing, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { FitTheme } from "@nyxara-fit/shared";
import { useReduceMotion } from "@/components/a11y/system";
import { useLanguage } from "@/components/localization/language";
import { useFitAppearance, useThemeStyle } from "@/components/ui/appearance";
import { ButtonSurface, energyGradient, Icon, useFitStyles, type IconName } from "@/components/ui/primitives";
import { Text } from "@/components/ui/typography";
import { ExerciseChat, useSharedCoachThread } from "@/modules/exercises/components/exercise-questions";

const coachEvent = "fit:open-coach";
// nnkienn: vườn nhỏ — mở khung trò chuyện từ bất kỳ thẻ nào trên màn có thanh tab
export function openFitCoach() {
  DeviceEventEmitter.emit(coachEvent);
}

type Tab = "today" | "workout" | "journal";

// nnkienn: chuyển động — nảy nhẹ khi xuất hiện (biểu tượng tab vừa chọn, dòng trong bảng ghi nhanh); tắt khi máy bật giảm chuyển động
function PopIn({ children, delay = 0, rise = false }: { children: ReactNode; delay?: number; rise?: boolean }) {
  const reduce = useReduceMotion();
  const progress = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) return;
    const animation = Animated.timing(progress, { toValue: 1, duration: rise ? 320 : 520, delay, easing: Easing.out(Easing.back(rise ? 1 : 2.4)), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [delay, progress, reduce, rise]);
  const style = rise
    ? { opacity: progress, transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }
    : { transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }] };
  return <Animated.View style={style}>{children}</Animated.View>;
}

// nnkienn: thanh tab nổi, nút ghi nhanh gradient và bảng tác vụ
const createUi = (theme: FitTheme) => StyleSheet.create({
  bar: {
    flexDirection: "row", alignItems: "center", alignSelf: "center", width: "100%", maxWidth: 520, minHeight: 66,
    marginTop: 4, paddingHorizontal: 2, paddingVertical: 3, borderRadius: theme.radius, backgroundColor: theme.surface,
    borderWidth: 1, borderColor: theme.surfaceBorder,
  },
  tab: { flex: 1, minHeight: 56, alignItems: "center", justifyContent: "center", gap: 2, borderRadius: 18, backgroundColor: "transparent" },
  tabActive: { backgroundColor: theme.accent },
  label: { color: theme.muted, fontSize: 11, fontWeight: "600", textAlign: "center" },
  labelActive: { color: theme.primary, fontWeight: "700" },
  plus: { width: 56, height: 56, alignItems: "center", justifyContent: "center", ...energyGradient(theme) },
  scrim: { flex: 1, justifyContent: "flex-end", backgroundColor: theme.ink + "75" },
  sheet: {
    alignSelf: "center", width: "100%", maxWidth: 560, maxHeight: "90%", paddingHorizontal: 20, paddingTop: 10,
    backgroundColor: theme.surface, borderTopLeftRadius: 30, borderTopRightRadius: 30,
  },
  action: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 68, paddingVertical: 10, borderRadius: 0, backgroundColor: "transparent" },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border },
  actionIcon: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  actionText: { flex: 1, color: theme.text, fontSize: 16, fontWeight: "700" },
  coach: { height: "86%", overflow: "hidden", backgroundColor: theme.background, borderTopLeftRadius: 30, borderTopRightRadius: 30 },
  coachHeading: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, backgroundColor: theme.surface },
});

// nnkienn: dùng chung cho Hôm nay, Tập luyện và Dinh dưỡng; + mở bảng ghi nhanh, AI mở trò chuyện
export function FitTabBar({ active }: { active: Tab }) {
  const ui = useThemeStyle(createUi);
  const styles = useFitStyles();
  const { theme, dark } = useFitAppearance();
  const { t } = useLanguage();
  const { bottom, left, right } = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const reduce = useReduceMotion();
  const compact = (width - left - right) / Math.max(1, fontScale) < 375;
  const [open, setOpen] = useState<"quick" | "coach">();
  // nnkienn: chỉ màn đang hiển thị mở hộp chat dùng chung khi nhận sự kiện mở từ Vườn nhỏ hay sau chụp món
  useFocusEffect(useCallback(() => {
    const subscription = DeviceEventEmitter.addListener(coachEvent, () => setOpen("coach"));
    return () => subscription.remove();
  }, []));
  const thread = useSharedCoachThread();
  const tabs = [
    { key: "today", href: "/", icon: "today", label: t.dashboard.today },
    { key: "workout", href: "/workout", icon: "workout", label: t.dashboard.training },
    { key: "journal", href: "/journal", icon: "journal", label: t.journal.title, shortLabel: t.journal.tabShort },
  ] as const;
  const actions: { icon: IconName; color: string; label: string; href: Href }[] = [
    { icon: "camera", color: theme.energy, label: t.journal.captureMeal, href: { pathname: "/journal", params: { capture: "meal" } } },
    { icon: "meal", color: theme.carbs, label: t.journal.logMeal, href: { pathname: "/journal", params: { entry: "meal" } } },
    { icon: "water", color: theme.water, label: t.dashboard.waterAdd, href: { pathname: "/journal", params: { entry: "water" } } },
    { icon: "weight", color: theme.fat, label: t.dashboard.logWeight, href: { pathname: "/journal", params: { entry: "weight" } } },
    { icon: "play", color: theme.primary, label: t.workout.open, href: "/workout" },
  ];

  // nnkienn: rung nhẹ khi đổi tab, quay về màn đã có trong ngăn xếp thay vì chồng thêm
  function go(href: Href) {
    void selectionAsync();
    setOpen(undefined);
    router.navigate(href);
  }

  // nnkienn: từ khung chat mở đúng luồng chụp ảnh của Nhật ký và nhớ quay lại chat khi xác nhận xong
  function captureMealFromCoach() {
    thread.markReturnToCoach();
    go({ pathname: "/journal", params: { capture: "meal" } });
  }

  // nnkienn: tên ngắn chỉ dùng cho nhãn hiển thị khi thiếu chỗ
  const tab = (item: typeof tabs[number]) => {
    const selected = item.key === active;
    return <ButtonSurface key={item.key} accessibilityRole="tab" accessibilityLabel={item.label} accessibilityState={{ selected }}
      onPress={() => { if (!selected) go(item.href); }} style={[ui.tab, selected && ui.tabActive]} pressedStyle={ui.tabActive}>
      {selected ? <PopIn><Icon name={item.icon} color={theme.primary} /></PopIn> : <Icon name={item.icon} color={theme.muted} />}
      <Text style={[ui.label, selected && ui.labelActive]} numberOfLines={1}>{compact && "shortLabel" in item ? item.shortLabel : item.label}</Text>
    </ButtonSurface>;
  };

  return <>
    <View style={{ paddingLeft: 12 + left, paddingRight: 12 + right, paddingBottom: Math.max(12, bottom) }}>
    <View style={[ui.bar, !dark && { boxShadow: `0 10px 28px -16px ${theme.ink}46` }]} accessibilityRole="tabbar">
      {tab(tabs[0])}
      {tab(tabs[1])}
        <ButtonSurface accessibilityLabel={t.dashboard.quickLogOpen} onPress={() => { void selectionAsync(); setOpen("quick"); }}
          style={ui.plus} pressedStyle={energyGradient(theme)}>
          <Icon name="plus" size={26} color={theme.onBrand} />
        </ButtonSurface>
      {tab(tabs[2])}
      <ButtonSurface accessibilityLabel={t.coach.shortcut} onPress={() => { void selectionAsync(); setOpen("coach"); }}
        style={ui.tab} pressedStyle={ui.tabActive}>
        <Icon name="coach" color={theme.muted} />
        <Text style={ui.label} numberOfLines={1}>{t.coach.tab}</Text>
      </ButtonSurface>
    </View>
    </View>

    <Modal transparent animationType={reduce ? "none" : "slide"} visible={open === "quick"} onRequestClose={() => setOpen(undefined)}>
      <View style={ui.scrim}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(undefined)} accessible={false} />
        <View style={[ui.sheet, { paddingBottom: Math.max(20, bottom + 8) }]} accessibilityViewIsModal>
          <View style={ui.coachHeading}>
            <Text accessibilityRole="header" style={[styles.header, { flex: 1 }]}>{t.dashboard.quickLog}</Text>
            <ButtonSurface accessibilityLabel={t.journal.cancel} onPress={() => setOpen(undefined)} style={styles.iconButton}>
              <Icon name="close" color={theme.text} />
            </ButtonSurface>
          </View>
          <ScrollView bounces={false}>
          {actions.map((action, index) => <PopIn key={action.icon} rise delay={60 + index * 45}>
            <ButtonSurface accessibilityLabel={action.label} onPress={() => go(action.href)}
              style={[ui.action, index > 0 && ui.divider]} pressedStyle={{ backgroundColor: theme.soft }}>
              <View style={[ui.actionIcon, { backgroundColor: theme.accent }]}><Icon name={action.icon} color={action.color} /></View>
              <Text style={ui.actionText}>{action.label}</Text>
            </ButtonSurface></PopIn>)}
          </ScrollView>
        </View>
      </View>
    </Modal>

    <Modal transparent animationType={reduce ? "none" : "slide"} visible={open === "coach"} onRequestClose={() => setOpen(undefined)}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={ui.scrim}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(undefined)} accessible={false} />
        <View style={[ui.coach, { paddingBottom: bottom }]} accessibilityViewIsModal>
          <View style={ui.coachHeading}>
            <Text accessibilityRole="header" style={[styles.header, { flex: 1 }]}>{t.coach.shortcut}</Text>
            <ButtonSurface accessibilityLabel={t.coach.closeChat} onPress={() => setOpen(undefined)} style={[styles.iconButton, styles.secondary]}>
              <Icon name="close" color={theme.text} />
            </ButtonSurface>
          </View>
          {/* nnkienn: dùng chung một đoạn chat giữa các tab, có gợi ý nhanh theo màn và lối chụp món */}
          <ExerciseChat thread={thread} onCaptureMeal={captureMealFromCoach}
            suggestions={t.coach.quickQuestions[active]} />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  </>;
}
