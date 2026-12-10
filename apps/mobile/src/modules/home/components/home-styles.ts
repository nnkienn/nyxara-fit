import { StyleSheet } from "react-native";
import { type FitTheme } from "@nyxara-fit/shared";
import { dawnGradient } from "@/components/ui/primitives";


// nnkienn: dải Bình minh, thẻ buổi tập và các ô nước, tiến độ
export const createOverviewStyles = (theme: FitTheme) => StyleSheet.create({
  band: { ...dawnGradient(theme), marginHorizontal: -12, marginTop: -12,
    borderBottomLeftRadius: 34, borderBottomRightRadius: 34, padding: 12, paddingBottom: 16, gap: 10 },
  greeting: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", gap: 8 },
  greetingText: { flex: 1, gap: 3 },
  session: { padding: 12, gap: 8, borderRadius: 22 },
  tagRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tag: { alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 4, borderRadius: theme.buttonRadius,
    overflow: "hidden", color: theme.accentText, backgroundColor: theme.accent, fontWeight: "600", fontSize: 13 },
  streak: { backgroundColor: theme.surface, color: theme.primaryStrong },
  // nnkienn: căn cứ cá nhân hoá và buổi kế tiếp của tóm tắt Hôm nay
  basis: { gap: 6 },
  basisLabel: { color: theme.muted, fontSize: 13, fontWeight: "500" },
  basisChip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: theme.buttonRadius, overflow: "hidden",
    borderWidth: 1, borderColor: theme.surfaceBorder, backgroundColor: theme.surface, color: theme.text,
    fontSize: 13, fontWeight: "600" },
  next: { alignSelf: "flex-start", alignItems: "center", paddingHorizontal: 10, paddingVertical: 4,
    borderRadius: theme.buttonRadius, backgroundColor: theme.waterSurface },
  nextText: { color: theme.waterStrong, fontSize: 14, fontWeight: "600" },
  exerciseRow: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 28 },
  exerciseNumber: { minWidth: 26, textAlign: "center", paddingHorizontal: 4 },
  exerciseName: { flex: 1, fontSize: 14, fontWeight: "600" },
  skeleton: { minHeight: 64, borderRadius: 16, backgroundColor: theme.raised },
  tiles: { flexDirection: "row", gap: 8 },
  tile: { flex: 1, padding: 12, gap: 6, borderRadius: 20 },
  water: { backgroundColor: theme.waterSurface },
  waterNumber: { color: theme.waterStrong, fontWeight: "700", fontSize: 24, fontVariant: ["tabular-nums"] },
  waterLabel: { color: theme.waterStrong, fontSize: 13 },
  waterButton: { paddingHorizontal: 8, alignSelf: "flex-start" },
  weekNumber: { color: theme.primary, fontWeight: "700", fontSize: 24, fontVariant: ["tabular-nums"] },
  simpleHero: { ...dawnGradient(theme), padding: 16, borderRadius: theme.radius, gap: 12 },
  simpleTitle: { fontSize: 40, lineHeight: 45, letterSpacing: -.8, fontWeight: "700" },
  simpleWeek: { backgroundColor: theme.waterSurface, borderRadius: 20, gap: 8, padding: 16 },
  simpleWeekNumber: { color: theme.waterStrong, fontSize: 40, fontWeight: "700", fontVariant: ["tabular-nums"] },
});

// nnkienn: giữ bố cục và dùng màu từ cài đặt giao diện
export const createSettingsStyles = (theme: FitTheme) => StyleSheet.create({
  heading: { gap: 7, paddingVertical: 5 },
  group: { gap: 8 },
  list: { padding: 0, gap: 0 },
  item: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 15, paddingVertical: 12, minHeight: 58 },
  separator: { borderTopColor: theme.border, borderTopWidth: StyleSheet.hairlineWidth },
  itemCopy: { flex: 1, gap: 2 },
  itemTitle: { color: theme.text, fontSize: 16, fontWeight: "700" },
  itemDetail: { color: theme.muted, fontSize: 14, lineHeight: 20 },
});
