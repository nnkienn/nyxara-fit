import { useEffect, useState } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import type { components, FitTheme } from "@nyxara-fit/shared";
import type { ReactNode } from "react";
import { useLanguage } from "@/components/localization/language";
import { Text } from "@/components/ui/typography";
import { useFitAppearance, useThemeStyle } from "@/components/ui/appearance";
import { useFitStyles, useReducedMotion } from "@/components/ui/primitives";

type MealDay = components["schemas"]["DailyMeals" | "MealHistoryDay"];

// nnkienn: biểu diễn độ đầy từ số máy chủ, kèm chỉ số bằng chữ ở ngoài thanh
export function NutritionMeter({ value, goal, color }: { value: number; goal: number; color: string }) {
  const ui = useNutritionStyles();
  if (goal <= 0) return null;
  return <View style={ui.meter} accessible={false}>
    <View style={{ backgroundColor: color, height: "100%", width: `${Math.min(1, value / goal) * 100}%` }} />
  </View>;
}

// nnkienn: cùng thứ bậc calo và macro với web, dùng đúng số liệu của ngày đang xem
export function NutritionSummary({ meals, title }: { meals: MealDay; title?: string }) {
  const ui = useNutritionStyles();
  const styles = useFitStyles();
  const { theme: palette } = useFitAppearance();
  const { t, locale } = useLanguage();
  const copy = t.journal;
  const n = new Intl.NumberFormat(locale);
  const daily = "calorie_target" in meals ? meals : undefined;
  return <View style={[styles.panel, ui.card]}>
    <Text accessibilityRole="header" style={ui.energyTitle}>{title ?? copy.summary}</Text>
    <View style={ui.energy}>
      <View style={ui.energyTop}>
        {daily && daily.calorie_target > 0 && <CalorieRing fraction={daily.consumed_calories / daily.calorie_target}
          size={64} stroke={5} color={palette.energy} track={palette.track} center={palette.surface} />}
        <View style={ui.energyNumbers}>
          <Text style={ui.energyLabel}>{daily ? daily.remaining_calories < 0 ? copy.overCalories : copy.remaining : copy.consumed}</Text>
          <Text style={ui.energyValue}>{n.format(daily ? Math.abs(daily.remaining_calories) : meals.consumed_calories)} <Text style={ui.energyUnit}>{t.plan.calorieUnit}</Text></Text>
        </View>
      </View>
      {daily && <>
        <View style={ui.energyDetail}>
          <View><Text style={ui.energyLabel}>{copy.consumed}</Text><Text style={ui.energyDetailNumber}>{n.format(daily.consumed_calories)} {t.plan.calorieUnit}</Text></View>
          <View><Text style={ui.energyLabel}>{t.dashboard.calorieGoal}</Text><Text style={ui.energyDetailNumber}>{n.format(daily.calorie_target)} {t.plan.calorieUnit}</Text></View>
        </View>
      </>}
    </View>
    <MacroRow meals={meals} />
  </View>;
}

// nnkienn: vòng calo bằng hai nửa vòng xoay, chạy từ 0 tới tỉ lệ thật khi mở màn; số đọc ở chữ bên cạnh
function CalorieRing({ fraction, size, stroke, color, track, center, children }: {
  fraction: number; size: number; stroke: number; color: string; track: string; center: string; children?: ReactNode;
}) {
  const reduce = useReducedMotion();
  const [turn] = useState(() => new Animated.Value(0));
  const target = Math.max(0, Math.min(1, fraction)) * 360;
  useEffect(() => {
    if (reduce) { turn.setValue(target); return; }
    const motion = Animated.timing(turn, { toValue: target, duration: 1100, delay: 150, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    motion.start();
    return () => motion.stop();
  }, [reduce, target, turn]);
  const half = { position: "absolute", top: 0, bottom: 0, width: size / 2, overflow: "hidden" } as const;
  const arc = { position: "absolute", top: 0, width: size, height: size, borderRadius: size / 2, borderWidth: stroke,
    borderColor: "transparent", borderTopColor: color, borderRightColor: color } as const;
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: track }} accessible={false}>
    <View style={[half, { right: 0 }]}>
      <Animated.View style={[arc, { right: 0, transform: [{ rotate: turn.interpolate({ inputRange: [0, 180, 360], outputRange: ["-135deg", "45deg", "45deg"] }) }] }]} />
    </View>
    <View style={[half, { left: 0 }]}>
      <Animated.View style={[arc, { left: 0, transform: [{ rotate: turn.interpolate({ inputRange: [0, 180, 360], outputRange: ["45deg", "45deg", "225deg"] }) }] }]} />
    </View>
    <View style={{ position: "absolute", top: stroke, left: stroke, right: stroke, bottom: stroke, borderRadius: size / 2,
      backgroundColor: center, alignItems: "center", justifyContent: "center" }}>{children}</View>
  </View>;
}

// nnkienn: khối calo màu thương hiệu của Hôm nay: đã ăn, vòng còn lại, mục tiêu; macro là thẻ trắng đè mép dưới
export function NutritionHero({ meals, date }: { meals: components["schemas"]["DailyMeals"]; date: string }) {
  const ui = useNutritionStyles();
  const { theme: palette } = useFitAppearance();
  const { t, locale } = useLanguage();
  const n = new Intl.NumberFormat(locale);
  const over = meals.remaining_calories < 0;
  const side = (label: string, value: number) => <View style={ui.heroSide}>
    <Text style={ui.heroLabel}>{label}</Text>
    <Text style={ui.heroSideValue}>{n.format(value)}</Text>
    <Text style={ui.heroLabel}>{t.plan.calorieUnit}</Text>
  </View>;
  return <View>
    <View style={ui.hero}>
      <Text style={ui.heroDate}>{date}</Text>
      <Text accessibilityRole="header" style={ui.heroTitle}>{t.dashboard.todayNutrition}</Text>
      <View style={ui.heroRow}>
        {side(t.journal.consumed, meals.consumed_calories)}
        <CalorieRing fraction={meals.calorie_target > 0 ? meals.consumed_calories / meals.calorie_target : 0} size={150} stroke={10}
          color={palette.onBrand} track={palette.brandTrack} center={palette.brand}>
          <Text style={ui.heroLabel}>{over ? t.journal.overCalories : t.journal.remaining}</Text>
          <Text style={ui.heroValue}>{n.format(Math.abs(meals.remaining_calories))}</Text>
          <Text style={ui.heroLabel}>{t.plan.calorieUnit}</Text>
        </CalorieRing>
        {side(t.dashboard.calorieGoal, meals.calorie_target)}
      </View>
    </View>
    <View style={ui.heroMacros}><MacroRow meals={meals} /></View>
  </View>;
}

// nnkienn: ba macro với thanh màu riêng, dùng chung cho thẻ tóm tắt và khối calo Hôm nay
function MacroRow({ meals }: { meals: MealDay }) {
  const ui = useNutritionStyles();
  const { theme: palette } = useFitAppearance();
  const { t, locale } = useLanguage();
  const n = new Intl.NumberFormat(locale);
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
      return <View style={ui.macro} key={key}>
        <Text style={ui.label}>{label}</Text>
        <Text style={ui.macroValue} accessibilityLabel={value == null ? t.journal.noValue : undefined}>
          {value == null ? "—" : n.format(value)}{goal != null && <Text style={ui.label}> / {n.format(goal)}</Text>}
          {(value != null || goal != null) && <Text style={ui.label}> {t.plan.gram}</Text>}
        </Text>
        {value != null && goal != null && <NutritionMeter value={value} goal={goal} color={color} />}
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
    <View style={[ui.skeleton, { minHeight: 64 }]} />
    <View style={ui.macroRow}>
      {[0, 1, 2].map(key => <View key={key} style={[ui.macro, ui.skeleton]} />)}
    </View>
  </View>;
}

// nnkienn: áp dụng màu chủ đề trên phần số liệu, thẻ và các tác vụ dinh dưỡng
const createNutritionStyles = (palette: FitTheme) => StyleSheet.create({
  scrim: { flex: 1, justifyContent: "flex-end", backgroundColor: "#0c0e0e66" },
  scrimTap: StyleSheet.absoluteFill,
  sheet: { alignSelf: "center", width: "100%", maxWidth: 560, maxHeight: "90%", backgroundColor: palette.raised,
    borderWidth: StyleSheet.hairlineWidth, borderColor: palette.surfaceBorder, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  sheetHeading: { flexDirection: "row", alignItems: "center", padding: 16, gap: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: palette.border },
  sheetBody: { gap: 12, padding: 16 },
  screen: { backgroundColor: palette.background },
  skeleton: { minHeight: 40, borderRadius: 12, backgroundColor: palette.soft },
  hero: { marginHorizontal: -12, marginTop: -12, paddingHorizontal: 20, paddingTop: 4, paddingBottom: 60, gap: 4,
    backgroundColor: palette.brand, borderBottomLeftRadius: 32, borderBottomRightRadius: 32 },
  heroDate: { color: palette.onBrand, fontSize: 14, fontWeight: "600" },
  heroTitle: { color: palette.onBrand, fontSize: 18, fontWeight: "800" },
  heroRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 12 },
  heroSide: { flex: 1, alignItems: "center", gap: 2 },
  heroLabel: { color: palette.onBrand, fontSize: 13, fontWeight: "600", textAlign: "center" },
  heroSideValue: { color: palette.onBrand, fontSize: 24, fontWeight: "800", fontVariant: ["tabular-nums"] },
  heroValue: { color: palette.onBrand, fontSize: 38, fontWeight: "800", letterSpacing: -1.2, fontVariant: ["tabular-nums"] },
  heroMacros: { marginTop: -44, marginHorizontal: 6, padding: 14, borderRadius: 24, backgroundColor: palette.surface,
    boxShadow: "0 1px 2px rgba(0, 0, 0, 0.04), 0 10px 24px rgba(0, 0, 0, 0.08)" },
  energy: { gap: 11 },
  energyTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  energyNumbers: { flex: 1, minWidth: 0, gap: 3 },
  energyTitle: { color: palette.text, fontSize: 17, fontWeight: "700" },
  energyLabel: { color: palette.muted, fontSize: 13, fontWeight: "600" },
  energyValue: { color: palette.text, fontSize: 32, fontWeight: "800", letterSpacing: -1.7, fontVariant: ["tabular-nums"] },
  energyUnit: { color: palette.muted, fontSize: 15, fontWeight: "600", letterSpacing: 0 },
  energyDetail: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 12 },
  energyDetailNumber: { color: palette.text, fontSize: 15, fontWeight: "700", fontVariant: ["tabular-nums"] },
  meter: { backgroundColor: palette.track, height: 5, borderRadius: 99, overflow: "hidden" },
  macroRow: { gap: 8, flexDirection: "row", flexWrap: "wrap" },
  macro: { flexGrow: 1, flexBasis: 72, gap: 4, padding: 8 },
  macroValue: { color: palette.text, fontSize: 18, fontWeight: "700", fontVariant: ["tabular-nums"] },
  label: { color: palette.muted, fontSize: 13, fontWeight: "600" },
  dateArrowText: { fontSize: 26, fontWeight: "600", color: palette.primaryStrong },
  dayStrip: { flexDirection: "row", alignItems: "center", gap: 2 },
  dayArrow: { width: 30, minHeight: 56, alignItems: "center", justifyContent: "center", backgroundColor: "transparent" },
  dayItem: { flex: 1, minHeight: 56, alignItems: "center", justifyContent: "center", gap: 2, borderRadius: 14, backgroundColor: "transparent" },
  dayItemActive: { backgroundColor: palette.brand, boxShadow: "0 4px 12px rgba(11, 125, 110, 0.3)" },
  dayWeek: { color: palette.muted, fontSize: 11, fontWeight: "700" },
  dayNumber: { color: palette.text, fontSize: 17, fontWeight: "800", fontVariant: ["tabular-nums"] },
  dayTextActive: { color: palette.onBrand },
  sections: { flexDirection: "row", gap: 4, padding: 4, borderRadius: 16, backgroundColor: palette.track },
  section: { flex: 1, alignItems: "center", justifyContent: "center", padding: 7, minHeight: 44, borderRadius: 12, backgroundColor: "transparent" },
  sectionActive: { backgroundColor: palette.surface, boxShadow: "0 1px 3px rgba(17, 24, 39, 0.1)" },
  mealRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 4, backgroundColor: "transparent" },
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
  waterSummary: { padding: 11, gap: 5 },
  waterText: { color: palette.muted, fontSize: 14, fontWeight: "600", fontVariant: ["tabular-nums"] },
  weightActions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  weightIcon: { width: 17, height: 16, borderWidth: 1.5, borderColor: palette.primaryStrong, borderRadius: 5, alignItems: "center", paddingTop: 2 },
  weightDial: { width: 8, height: 5, borderWidth: 1, borderColor: palette.primaryStrong, borderTopStartRadius: 4, borderTopEndRadius: 4 },
  weightSummary: { flexGrow: 1, gap: 2 },
  historyToggle: { borderTopWidth: 1, borderTopColor: palette.border, flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: palette.buttonHeight, paddingHorizontal: 8, gap: 8 },
  stat: { color: palette.text, fontSize: 27, fontWeight: "800", letterSpacing: -.8, fontVariant: ["tabular-nums"] },
  rowAction: { minHeight: palette.buttonHeight, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, backgroundColor: palette.background },
});

// nnkienn: chia sẻ kiểu giữa tổng quan dinh dưỡng và các mục ghi
export function useNutritionStyles() {
  return useThemeStyle(createNutritionStyles);
}
