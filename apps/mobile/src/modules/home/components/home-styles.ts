import { StyleSheet } from "react-native";
import { type FitTheme } from "@nyxara-fit/shared";
import { dawnGradient } from "@/components/ui/primitives";


// nnkienn: dải Bình minh, thẻ buổi tập và thẻ tiến độ tuần
export const createOverviewStyles = (theme: FitTheme) => StyleSheet.create({
  band: { ...dawnGradient(theme), marginHorizontal: -12, marginTop: -12,
    borderBottomLeftRadius: 34, borderBottomRightRadius: 34, padding: 12, paddingBottom: 16, gap: 10 },
  greeting: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", gap: 8 },
  greetingText: { flex: 1, gap: 3 },
  session: { padding: 16, gap: 12, borderRadius: 22 },
  sessionHeading: { flexDirection: "row", alignItems: "center", gap: 8 },
  sessionText: { flex: 1, gap: 6 },
  restDay: { backgroundImage: `linear-gradient(165deg, ${theme.waterSurface}, ${theme.surface} 62%)` },
  restArt: { width: "36%", maxWidth: 160, aspectRatio: 172 / 112 },
  tagRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tag: { alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 4, borderRadius: theme.buttonRadius,
    overflow: "hidden", color: theme.accentText, backgroundColor: theme.accent, fontWeight: "600", fontSize: 13 },
  streak: { backgroundColor: theme.surface, color: theme.primaryStrong },
  // nnkienn: ngày và lối mở lịch tuần cùng vùng chạm, tự xuống dòng khi thiếu chỗ
  weekLink: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12,
    borderRadius: 0, borderTopWidth: 1, borderTopColor: theme.border },
  calendar: { padding: 10, borderRadius: 14, backgroundColor: theme.waterSurface },
  weekContent: { flex: 1, flexDirection: "row", flexWrap: "wrap", alignItems: "center", rowGap: 4, columnGap: 8 },
  next: { flexGrow: 1, maxWidth: "100%", gap: 2 },
  nextDate: { fontSize: 18, lineHeight: 24 },
  weekAction: { flexDirection: "row", alignItems: "center", gap: 4, maxWidth: "100%" },
  weekLabel: { flexShrink: 1, color: theme.primaryStrong, fontSize: 15, fontWeight: "600" },
  exerciseRow: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 28 },
  exerciseNumber: { minWidth: 26, textAlign: "center", paddingHorizontal: 4 },
  exerciseName: { flex: 1, fontSize: 14, fontWeight: "600" },
  skeleton: { minHeight: 64, borderRadius: 16, backgroundColor: theme.raised },
  // nnkienn: giữ một vùng cuộn và thêm cột số liệu khi đủ rộng
  metrics: { gap: theme.gap },
  metricsRow: { flexDirection: "row" },
  nutritionColumn: { flex: 7 },
  weekColumn: { flex: 5, justifyContent: "center" },
  tile: { minHeight: 44, padding: 12, gap: 6, borderRadius: 20 },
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
  itemIcon: {
    width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center",
    backgroundColor: theme.background, borderWidth: 1, borderColor: theme.border,
  },
  itemIconWater: { backgroundColor: theme.waterSurface, borderColor: theme.waterSoft },
  itemIconDanger: { backgroundColor: theme.dangerSurface, borderColor: "transparent" },
  separator: { borderTopColor: theme.border, borderTopWidth: StyleSheet.hairlineWidth },
  itemCopy: { flex: 1, gap: 2 },
  itemTitle: { color: theme.text, fontSize: 16, fontWeight: "700" },
  itemTitleDanger: { color: theme.danger },
  itemDetail: { color: theme.muted, fontSize: 14, lineHeight: 20 },
});
