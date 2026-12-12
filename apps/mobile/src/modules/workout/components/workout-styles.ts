import { StyleSheet } from "react-native";
import { fitDisplayFont } from "@/components/ui/typography";
import { type FitTheme } from "@nyxara-fit/shared";
import { dawnGradient } from "@/components/ui/primitives";

// nnkienn: bố cục từ tổng quan buổi tới dải nghỉ màu xanh
export const createUi = (theme: FitTheme) => StyleSheet.create({
  hero: { ...dawnGradient(theme), borderRadius: theme.radius, overflow: "hidden" },
  heroImage: { width: "100%", aspectRatio: 2 },
  // nnkienn: giữ hàng chữ co được cạnh Fit ở màn hẹp
  heroRow: { flexDirection: "row", alignItems: "center", padding: 16, gap: 8 },
  // nnkienn: tiêu đề và nhãn tự xuống dòng khi bật chữ lớn
  heroCopy: { flex: 1, minWidth: 0, gap: 8 },
  // nnkienn: Fit tĩnh trên hero không có ảnh
  heroMascot: { width: 72, height: 80, resizeMode: "contain" },
  // nnkienn: giữ bề rộng đọc của tổng quan như màn tập trên tablet
  overview: { width: "100%", maxWidth: 560, alignSelf: "center" },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tag: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: theme.buttonRadius,
    overflow: "hidden", backgroundColor: theme.accent, color: theme.accentText, fontSize: 13, fontWeight: "600" },
  skyTag: { backgroundColor: theme.waterSurface, color: theme.waterStrong },
  body: { gap: 14 },
  segment: { flexDirection: "row", gap: 8 },
  segmentItem: { flex: 1, minHeight: 48, padding: 6, alignItems: "center", justifyContent: "center", backgroundColor: theme.surface,
    borderWidth: 1.5, borderColor: theme.surfaceBorder },
  segmentText: { color: theme.muted, fontSize: 15, fontWeight: "600", textAlign: "center" },
  segmentTextActive: { color: theme.primary },
  list: { gap: 8 },
  exercise: { flexDirection: "row", alignItems: "center", gap: 12, padding: 10, borderRadius: 20,
    backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.surfaceBorder },
  exercisePressed: { backgroundColor: theme.raised },
  thumbnail: { width: 56, height: 56, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: theme.raised },
  thumbnailImage: { width: "92%", height: "92%", resizeMode: "contain", borderRadius: 12 },
  badge: { position: "absolute", top: -3, left: -3, minWidth: 28, minHeight: 28, paddingHorizontal: 4,
    borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: theme.accent },
  badgeText: { color: theme.accentText, fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] },
  exerciseName: { color: theme.text, fontSize: 16, fontWeight: "700" },
  // nnkienn: nhãn liều co theo bề rộng cột khi dùng chữ lớn
  dose: { maxWidth: "100%", flexShrink: 1, color: theme.accentText, fontSize: 13, fontWeight: "600", paddingHorizontal: 9, paddingVertical: 3, borderRadius: theme.buttonRadius,
    backgroundColor: theme.accent, overflow: "hidden" },
  dock: { width: "100%", maxWidth: 512, alignSelf: "center", paddingBottom: 4, gap: 8 },
  sessionPage: { width: "100%", maxWidth: 560, alignSelf: "center", paddingHorizontal: 16, gap: 16 },
  session: { gap: 16, padding: 16 },
  sessionTitle: { fontFamily: fitDisplayFont, color: theme.text, fontSize: 28, fontWeight: "700", letterSpacing: -.56, lineHeight: 33 },
  center: { textAlign: "center" },
  progressHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  trackLabel: { color: theme.primary, fontSize: 14, fontWeight: "600" },
  restProgress: { color: theme.waterStrong, flexShrink: 1 },
  track: { flexDirection: "row", gap: 5 },
  target: { alignSelf: "flex-start", color: theme.accentText, fontSize: 16, fontWeight: "600", paddingHorizontal: 13, paddingVertical: 7,
    borderRadius: theme.buttonRadius, backgroundColor: theme.accent, overflow: "hidden" },
  tip: { color: theme.muted, fontSize: 15, lineHeight: 23, paddingLeft: 12, borderLeftWidth: 3, borderLeftColor: theme.accentOutline },
  actionRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  actionColumn: { flex: 1, minWidth: 0 },
  guide: { minHeight: 48, justifyContent: "center", paddingHorizontal: 4, backgroundColor: "transparent" },
  restBackground: { backgroundImage: `linear-gradient(180deg, ${theme.waterSurface}, ${theme.background})` },
  restSession: { flex: 1, gap: 14 },
  restTag: { alignSelf: "center", paddingHorizontal: 12, paddingVertical: 5, borderRadius: theme.buttonRadius,
    overflow: "hidden", backgroundColor: theme.accent, color: theme.accentText, fontSize: 14, fontWeight: "600" },
  efforts: { gap: 10 },
  completionWeek: { padding: 14, borderRadius: 20, backgroundColor: theme.waterSurface, gap: 8 },
});
