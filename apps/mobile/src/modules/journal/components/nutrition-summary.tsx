import { useEffect, useState } from "react";
import { Animated, Easing, StyleSheet, View, useWindowDimensions } from "react-native";
import type { MealDay, FitTheme } from "@nyxara-fit/shared";
import type { ReactNode } from "react";
import { useLanguage } from "@/components/localization/language";
import { Text } from "@/components/ui/typography";
import { useFitAppearance, useThemeStyle } from "@/components/ui/appearance";
import { energyGradient, Icon, useFitStyles } from "@/components/ui/primitives";
import { useReduceMotion } from "@/components/a11y/system";

// nnkienn: diễn tả độ đầy từ tiến độ hoặc số máy chủ bằng biến đổi scale, không thay đổi bố cục
export function NutritionMeter({ value, goal, progress, color }: {
  value?: number; goal?: number; progress?: number; color: string;
}) {
  const ui = useNutritionStyles();
  const reduce = useReduceMotion();
  const ratio = progress != null ? progress : (goal && goal > 0 && value != null ? value / goal : 0);
  const target = Math.max(0, Math.min(1, ratio));
  const [fill] = useState(() => new Animated.Value(reduce ? target : 0));
  useEffect(() => {
    if (reduce) { fill.setValue(target); return; }
    const motion = Animated.timing(fill, { toValue: target, duration: 600, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    motion.start();
    return () => motion.stop();
  }, [fill, reduce, target]);
  if (progress == null && (!goal || goal <= 0)) return null;
  return <View style={ui.meter} accessible={false}>
    <Animated.View style={{ flex: 1, backgroundColor: color, transformOrigin: "left", transform: [{ scaleX: fill }] }} />
  </View>;
}

// nnkienn: dùng cùng thẻ năng lượng trên Hôm nay và Dinh dưỡng, đọc thẳng tiến độ và cờ từ backend
export function NutritionSummary({ meals, title }: { meals: MealDay; title?: string }) {
  const ui = useNutritionStyles();
  const styles = useFitStyles();
  const { theme } = useFitAppearance();
  const { t, locale } = useLanguage();
  const { fontScale } = useWindowDimensions();
  const copy = t.journal;
  const n = new Intl.NumberFormat(locale);
  const daily = "calorie_target" in meals ? meals : undefined;
  const hasGoal = Boolean(daily?.has_calorie_goal);
  const ring = hasGoal && fontScale <= 1.2;
  const energy = <>
    <Text style={ui.energyValue}>{n.format(daily ? Math.abs(daily.remaining_calories) : meals.consumed_calories)}</Text>
    <Text style={ui.energyUnit}>{t.plan.calorieUnit} {daily
      ? daily.is_over_target ? copy.overCaloriesSmall : copy.remainingSmall : copy.consumedSmall}</Text>
  </>;
  return <View style={[styles.panel, ui.card]}>
    {!!title && <Text accessibilityRole="header" style={styles.header}>{title}</Text>}
    {hasGoal && daily ? <View style={ring ? ui.energy : ui.energyStack}>
      {ring ? <ProgressRing fraction={daily.calorie_progress ?? 0}>{energy}</ProgressRing>
        : <View style={ui.energyStack}>{energy}</View>}
      <View style={[ui.energyDetail, ring && { flex: 1 }]}>
        <View style={ui.energyStat}>
          <View style={ui.macroHead}>
            <View style={[ui.dot, { backgroundColor: theme.primary }]} />
            <Text style={ui.label}>{copy.consumed}</Text>
          </View>
          <Text style={ui.energyDetailNumber}>{n.format(daily.consumed_calories)} <Text style={ui.label}>{t.plan.calorieUnit}</Text></Text>
        </View>
        <View style={ui.energyStat}>
          <View style={ui.macroHead}>
            <View style={[ui.dot, { backgroundColor: theme.water }]} />
            {/* nnkienn: đồng bộ hiển thị mục tiêu calo cạnh Đã ăn như trên web */}
            <Text style={ui.label}>{t.dashboard.calorieGoal}</Text>
          </View>
          <Text style={ui.energyDetailNumber}>{n.format(daily.calorie_target)} <Text style={ui.label}>{t.plan.calorieUnit}</Text></Text>
        </View>
      </View>
    </View> : <View style={ui.consumedHero}>
      <View style={ui.consumedBadge}>
        <Icon name="flame" size={22} color={theme.primaryStrong} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={ui.label}>{copy.consumed}</Text>
        <View style={{ flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", gap: 6 }}>
          <Text style={ui.consumedNumber}>{n.format(meals.consumed_calories)}</Text>
          <Text style={[ui.label, { fontSize: 15 }]}>{t.plan.calorieUnit}</Text>
        </View>
      </View>
    </View>}
    <MacroRow meals={meals} />
    {meals.goal_paused && <View style={ui.energyNotice}>
      <View style={{ marginTop: 2 }}><Icon name="weight" size={17} color={theme.primaryStrong} /></View>
      <Text style={ui.energyNoticeText}>{t.nutrition.goalPaused}</Text>
    </View>}
    {daily?.show_protein_shortfall && daily.protein_shortfall_g != null && <View style={ui.energyNotice}>
      <View style={{ marginTop: 2 }}><Icon name="flame" size={17} color={theme.primaryStrong} /></View>
      <Text style={ui.energyNoticeText}>
        {t.nutrition.proteinShortfall.replace("{amount}", n.format(daily.protein_shortfall_g))}
      </Text>
    </View>}
  </View>;
}

// nnkienn: vòng tiến độ dùng chung cho dinh dưỡng và vận động, giữ chữ độc lập khỏi hình trang trí
export function ProgressRing({ fraction, children }: { fraction: number; children: ReactNode }) {
  const { theme } = useFitAppearance();
  const reduce = useReduceMotion();
  const size = 124;
  const stroke = 9;
  const target = (1 - Math.max(0, Math.min(1, fraction))) * 360;
  const [turn] = useState(() => new Animated.Value(reduce ? target : 360));
  useEffect(() => {
    if (reduce) { turn.setValue(target); return; }
    const motion = Animated.timing(turn, { toValue: target, duration: 600, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    motion.start();
    return () => motion.stop();
  }, [reduce, target, turn]);
  const half = { position: "absolute", top: 0, bottom: 0, width: size / 2, overflow: "hidden" } as const;
  const arc = { position: "absolute", top: 0, width: size, height: size, borderRadius: size / 2, borderWidth: stroke,
    borderColor: "transparent", borderTopColor: theme.accent, borderRightColor: theme.accent } as const;
  return <View style={{ width: size, height: size, borderRadius: size / 2, overflow: "hidden" }}>
    <View style={[StyleSheet.absoluteFill, energyGradient(theme), { transform: [{ scaleX: -1 }] }]}
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[half, { right: 0 }]}>
        <Animated.View style={[arc, { right: 0, transform: [{ rotate: turn.interpolate({ inputRange: [0, 180, 360], outputRange: ["-135deg", "45deg", "45deg"] }) }] }]} />
      </View>
      <View style={[half, { left: 0 }]}>
        <Animated.View style={[arc, { left: 0, transform: [{ rotate: turn.interpolate({ inputRange: [0, 180, 360], outputRange: ["45deg", "45deg", "225deg"] }) }] }]} />
      </View>
    </View>
    <View style={{ flex: 1, margin: stroke, paddingHorizontal: 6, borderRadius: size / 2,
      backgroundColor: theme.surface, alignItems: "center", justifyContent: "center" }}>{children}</View>
  </View>;
}

// nnkienn: ba macro với thanh tiến độ đọc thẳng từ macro_progress do backend tính
function MacroRow({ meals }: { meals: MealDay }) {
  const ui = useNutritionStyles();
  const { theme: palette } = useFitAppearance();
  const { t, locale } = useLanguage();
  const n = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const daily = "calorie_target" in meals ? meals : undefined;
  const macros = [
    { key: "protein_g", label: t.plan.protein, color: palette.protein },
    { key: "carb_g", label: t.plan.carbs, color: palette.carbs },
    { key: "fat_g", label: t.plan.fat, color: palette.fat },
  ] as const;
  return <View style={ui.macroRow}>
    {macros.map(({ key, label, color }) => {
      const value = meals.consumed_macros[key];
      const goal = daily?.macro_targets[key];
      const progress = meals.macro_progress?.[key];
      return <View style={ui.macro} key={key}>
        <View style={ui.macroHead}>
          <View style={[ui.dot, { backgroundColor: color }]} />
          <Text style={ui.label}>{label}</Text>
        </View>
        <Text style={ui.macroValue} accessibilityLabel={value == null ? t.journal.noValue : undefined}>
          {value == null ? "—" : n.format(value)}{goal != null && <Text style={ui.label}> / {n.format(goal)}</Text>}
          {(value != null || goal != null) && <Text style={ui.label}> {t.plan.gram}</Text>}
        </Text>
        {value != null && progress != null && (goal != null || progress > 0) && (
          <NutritionMeter progress={progress} color={color} />
        )}
      </View>;
    })}
  </View>;
}

// nnkienn: giữ kích thước thẻ trong khi tải dữ liệu dinh dưỡng
export function NutritionSkeleton() {
  const ui = useNutritionStyles();
  const styles = useFitStyles();
  const { t } = useLanguage();
  return <View style={[styles.panel, ui.card]} accessible accessibilityRole="progressbar" accessibilityLabel={t.loading}>
    <View style={ui.energy}>
      <View style={[ui.skeleton, { width: 124, height: 124, borderRadius: 62 }]} />
      <View style={[ui.skeleton, { flex: 1 }]} />
    </View>
    <View style={ui.macroRow}>
      {[0, 1, 2].map(key => <View key={key} style={[ui.macro, ui.skeleton]} />)}
    </View>
  </View>;
}

// nnkienn: áp dụng màu chủ đề trên phần số liệu, thẻ và các tác vụ dinh dưỡng
const createNutritionStyles = (palette: FitTheme) => StyleSheet.create({
  scrim: { flex: 1, justifyContent: "flex-end", backgroundColor: palette.ink + "66" },
  scrimTap: StyleSheet.absoluteFill,
  sheet: { alignSelf: "center", width: "100%", maxWidth: 560, maxHeight: "90%", backgroundColor: palette.raised,
    borderWidth: StyleSheet.hairlineWidth, borderColor: palette.surfaceBorder, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  sheetHeading: { flexDirection: "row", alignItems: "center", padding: 16, gap: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: palette.border },
  sheetBody: { gap: 12, padding: 16 },
  screen: { backgroundColor: palette.background },
  skeleton: { minHeight: 40, borderRadius: 12, backgroundColor: palette.soft },
  energy: { flexDirection: "row", alignItems: "center", gap: 12 },
  energyStack: { gap: 2 },
  energyValue: { color: palette.text, fontSize: 23, fontWeight: "700", letterSpacing: -.46,
    textAlign: "center", fontVariant: ["tabular-nums"] },
  energyUnit: { color: palette.muted, fontSize: 12, fontWeight: "600", textAlign: "center" },
  energyDetail: { minWidth: 0, gap: 8 },
  energyStat: {
    flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", gap: 4,
    paddingHorizontal: 11, paddingVertical: 8, borderRadius: 13,
    backgroundColor: palette.background, borderWidth: 1, borderColor: palette.border,
  },
  energyDetailNumber: { color: palette.text, fontSize: 15.5, fontWeight: "700", fontVariant: ["tabular-nums"] },
  consumedHero: { flexDirection: "row", alignItems: "center", gap: 14 },
  consumedBadge: {
    width: 48, height: 48, borderRadius: 16, alignItems: "center", justifyContent: "center",
    backgroundColor: palette.accent,
  },
  consumedNumber: { color: palette.text, fontSize: 34, fontWeight: "800", letterSpacing: -.9, fontVariant: ["tabular-nums"] },
  energyNotice: {
    flexDirection: "row", alignItems: "flex-start", gap: 9,
    paddingHorizontal: 12, paddingVertical: 10, borderRadius: 14,
    backgroundColor: palette.soft, borderWidth: 1, borderColor: palette.accentOutline,
  },
  energyNoticeText: { flex: 1, color: palette.text, fontSize: 13.5, lineHeight: 19.5 },
  meter: { backgroundColor: palette.track, height: 6, borderRadius: 99, overflow: "hidden" },
  macroRow: { gap: 8, flexDirection: "row", flexWrap: "wrap" },
  macro: {
    flexGrow: 1, flexBasis: 90, gap: 6, paddingHorizontal: 11, paddingVertical: 10, borderRadius: 15,
    backgroundColor: palette.background, borderWidth: 1, borderColor: palette.border,
  },
  macroHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  macroValue: { color: palette.text, fontSize: 18, fontWeight: "700", fontVariant: ["tabular-nums"] },
  label: { color: palette.muted, fontSize: 13, fontWeight: "600" },
  dayStrip: { gap: 4, flexGrow: 1, justifyContent: "space-between" },
  dayItem: { flexGrow: 1, minWidth: 42, minHeight: 58, alignItems: "center", justifyContent: "center", gap: 3,
    paddingHorizontal: 4, borderRadius: 16, backgroundColor: "transparent" },
  dayItemToday: { backgroundColor: palette.accent },
  dayItemActive: { backgroundColor: palette.primary },
  dayWeek: { color: palette.muted, fontSize: 12, fontWeight: "700" },
  dayNumber: { color: palette.text, fontSize: 17, fontWeight: "700", fontVariant: ["tabular-nums"] },
  dayTextActive: { color: palette.primaryText },
  sections: { flexDirection: "row", gap: 8 },
  section: { flex: 1, alignItems: "center", justifyContent: "center", padding: 7, minHeight: 48, backgroundColor: palette.surface,
    borderWidth: 1.5, borderColor: palette.surfaceBorder },
  mealRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4, backgroundColor: "transparent" },
  mealAdd: { backgroundColor: palette.accent },
  mealIcon: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
  mealName: { color: palette.text, fontSize: 16, fontWeight: "800" },
  mealKcal: { color: palette.text, fontSize: 18, fontWeight: "800", fontVariant: ["tabular-nums"] },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  chip: { color: palette.text, fontSize: 11, fontWeight: "700", paddingHorizontal: 7, paddingVertical: 2, borderRadius: 99, overflow: "hidden" },
  sectionText: { color: palette.muted, fontSize: 14, fontWeight: "700", textAlign: "center" },
  activeSectionText: { color: palette.primaryStrong },
  card: { gap: 12 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 },
  form: { gap: 10, padding: 11, borderRadius: 12, backgroundColor: palette.background },
  empty: { padding: 11, borderRadius: 11, backgroundColor: palette.background },
  record: { gap: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: palette.border },
  mealText: { minHeight: 76, paddingVertical: 10, textAlignVertical: "top" },
  calories: { color: palette.primaryStrong, fontWeight: "700", fontVariant: ["tabular-nums"] },
  waterCard: { backgroundColor: palette.waterSurface },
  waterSummary: { gap: 5 },
  waterText: { color: palette.waterStrong, fontSize: 14, fontWeight: "600" },
  waterNumber: { color: palette.waterStrong, fontSize: 27, fontWeight: "700", fontVariant: ["tabular-nums"] },
  weightActions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  weightField: { justifyContent: "center" },
  weightNumber: { paddingHorizontal: 48, paddingVertical: 10, minHeight: 76, textAlign: "center", fontSize: 36,
    fontWeight: "700", fontVariant: ["tabular-nums"], borderColor: palette.accentOutline },
  weightUnits: { position: "absolute", left: 14, right: 14, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  weightUnit: { color: palette.primaryStrong, fontSize: 18, fontWeight: "700" },
  weightLast: { flexDirection: "row", justifyContent: "center", alignItems: "center", flexWrap: "wrap", gap: 5 },
  weightPhoto: { flexDirection: "row", alignItems: "center", gap: 10, padding: 14, borderRadius: 16, backgroundColor: palette.waterSurface },
  weightPhotoTitle: { color: palette.text, fontSize: 15, fontWeight: "700" },
  weightPhotoHint: { color: palette.text, fontSize: 14 },
  weightRetake: { maxWidth: "32%", color: palette.waterStrong, fontWeight: "700", textDecorationLine: "underline" },
  weightBasis: { fontSize: 14, color: palette.muted, textAlign: "center" },
  weightCancel: { flexGrow: 1, borderColor: palette.border },
  weightSave: { flexGrow: 3, flexShrink: 1 },
  weightSummary: { flexGrow: 1, gap: 2 },
  historyToggle: { borderTopWidth: 1, borderTopColor: palette.border, flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: palette.buttonHeight, paddingHorizontal: 8, gap: 8 },
  stat: { color: palette.text, fontSize: 27, fontWeight: "800", letterSpacing: -.8, fontVariant: ["tabular-nums"] },
  rowAction: { minHeight: palette.buttonHeight, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, backgroundColor: palette.background },
});

// nnkienn: chia sẻ kiểu giữa tổng quan dinh dưỡng và các mục ghi
export function useNutritionStyles() {
  return useThemeStyle(createNutritionStyles);
}
