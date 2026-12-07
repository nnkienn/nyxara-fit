import { StyleSheet, View } from "react-native";
import type { components, FitTheme } from "@nyxara-fit/shared";
import { useLanguage } from "@/components/localization/language";
import { Text } from "@/components/ui/typography";
import { useFitAppearance, useThemeStyle } from "@/components/ui/appearance";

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
  const { theme: palette } = useFitAppearance();
  const { t, locale } = useLanguage();
  const copy = t.journal;
  const n = new Intl.NumberFormat(locale);
  const daily = "calorie_target" in meals ? meals : undefined;
  const macros = [
    { key: "protein_g", label: t.plan.protein },
    { key: "carb_g", label: t.plan.carbs },
    { key: "fat_g", label: t.plan.fat },
  ] as const;
  return <View style={ui.summary}>
    <Text accessibilityRole="header" style={ui.energyTitle}>{title ?? copy.summary}</Text>
    <View style={ui.energy}>
      <View style={ui.energyTop}>
        {daily && daily.calorie_target > 0 && <CalorieRing fraction={daily.consumed_calories / daily.calorie_target} />}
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
    <View style={ui.macroRow}>
      {macros.map(({ key, label }) => {
        const value = meals.consumed_macros[key];
        const goal = daily?.macro_targets[key];
        return <View style={ui.macro} key={key}>
          <Text style={ui.label}>{label}</Text>
          <Text style={ui.macroValue} accessibilityLabel={value == null ? copy.noValue : undefined}>
            {value == null ? "—" : n.format(value)}{goal != null && <Text style={ui.label}> / {n.format(goal)}</Text>}
            {(value != null || goal != null) && <Text style={ui.label}> {t.plan.gram}</Text>}
          </Text>
          {value != null && goal != null && <NutritionMeter value={value} goal={goal} color={palette.progress} />}
        </View>;
      })}
    </View>
  </View>;
}

// nnkienn: báo tiến độ calo bằng hai nửa vòng, số và đơn vị đọc được cạnh vòng
function CalorieRing({ fraction }: { fraction: number }) {
  const ui = useNutritionStyles();
  const rotation = Math.max(0, Math.min(1, fraction)) * 360;
  return <View style={ui.ring} accessible={false}>
    <View style={[ui.half, { right: 0 }]}>
      <View style={[ui.arc, { right: 0, transform: [{ rotate: `${Math.min(rotation, 180) - 135}deg` }] }]} />
    </View>
    {rotation > 180 && <View style={[ui.half, { left: 0 }]}>
      <View style={[ui.arc, { left: 0, transform: [{ rotate: `${rotation - 135}deg` }] }]} />
    </View>}
    <View style={ui.ringCenter} />
  </View>;
}

// nnkienn: giữ kích thước thẻ trong khi tải dữ liệu dinh dưỡng
export function NutritionSkeleton() {
  const ui = useNutritionStyles();
  const { t } = useLanguage();
  return <View style={ui.summary} accessible accessibilityRole="progressbar" accessibilityLabel={t.loading}>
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
  summary: { padding: 16, gap: 12, backgroundColor: palette.surface, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, borderColor: palette.surfaceBorder, boxShadow: "0 3px 10px #0d172112" },
  skeleton: { minHeight: 40, borderRadius: 12, backgroundColor: palette.soft },
  ring: { width: 64, height: 64, borderRadius: 32, backgroundColor: palette.soft, position: "relative" },
  half: { position: "absolute", top: 0, bottom: 0, width: 32, overflow: "hidden" },
  arc: { position: "absolute", top: 0, width: 64, height: 64, borderRadius: 32, borderWidth: 5,
    borderColor: "transparent", borderTopColor: palette.progress, borderRightColor: palette.progress },
  ringCenter: { position: "absolute", top: 5, left: 5, width: 54, height: 54, borderRadius: 27, backgroundColor: palette.surface },
  energy: { gap: 11 },
  energyTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  energyNumbers: { flex: 1, minWidth: 0, gap: 3 },
  energyTitle: { color: palette.text, fontSize: 17, fontWeight: "700" },
  energyLabel: { color: palette.muted, fontSize: 13, fontWeight: "600" },
  energyValue: { color: palette.text, fontSize: 32, fontWeight: "800", letterSpacing: -1.7, fontVariant: ["tabular-nums"] },
  energyUnit: { color: palette.muted, fontSize: 15, fontWeight: "600", letterSpacing: 0 },
  energyDetail: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 12 },
  energyDetailNumber: { color: palette.text, fontSize: 15, fontWeight: "700", fontVariant: ["tabular-nums"] },
  meter: { backgroundColor: palette.border, height: 5, borderRadius: 99, overflow: "hidden" },
  macroRow: { gap: 8, flexDirection: "row", flexWrap: "wrap" },
  macro: { flexGrow: 1, flexBasis: 72, gap: 4, padding: 8, borderRadius: 12, backgroundColor: palette.raised },
  macroValue: { color: palette.text, fontSize: 18, fontWeight: "700", fontVariant: ["tabular-nums"] },
  label: { color: palette.muted, fontSize: 13, fontWeight: "600" },
  calendar: { flexDirection: "row", alignItems: "center", padding: 4, gap: 4, backgroundColor: palette.surface, borderRadius: 14, borderWidth: 1, borderColor: palette.border },
  dateArrowText: { fontSize: 26, fontWeight: "600", color: palette.primaryStrong },
  dateLabel: { flex: 1, paddingVertical: 6, alignItems: "center" },
  date: { textAlign: "center", color: palette.text, fontSize: 16, fontWeight: "700" },
  todayButton: { alignSelf: "center", justifyContent: "center", minHeight: palette.buttonHeight, paddingHorizontal: 12 },
  sections: { flexDirection: "row", flexWrap: "wrap", gap: 5, padding: 5, borderRadius: 15, backgroundColor: palette.surface, borderColor: palette.border, borderWidth: 1 },
  section: { flexBasis: 78, flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 7, minHeight: palette.buttonHeight },
  sectionText: { color: palette.muted, fontSize: 14, fontWeight: "700", textAlign: "center" },
  activeSectionText: { color: palette.primaryStrong },
  card: { padding: 16, gap: 12, borderRadius: 20, backgroundColor: palette.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: palette.surfaceBorder, boxShadow: "0 3px 10px #0d172112" },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 },
  form: { gap: 10, padding: 11, borderRadius: 12, backgroundColor: palette.background },
  empty: { padding: 11, borderRadius: 11, backgroundColor: palette.background },
  record: { gap: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: palette.border },
  mealText: { minHeight: 76, paddingVertical: 10, textAlignVertical: "top" },
  calories: { color: palette.primaryStrong, fontWeight: "700", fontVariant: ["tabular-nums"] },
  waterSummary: { padding: 11, gap: 5, borderRadius: 12, backgroundColor: palette.background },
  waterText: { color: palette.muted, fontSize: 14, fontWeight: "600" },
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
