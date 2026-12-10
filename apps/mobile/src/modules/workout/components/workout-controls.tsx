import { useEffect,useRef,useState } from "react";
import { Animated,Easing,View,useWindowDimensions } from "react-native";
import { Text } from "@/components/ui/typography";
import { useFitAppearance } from "@/components/ui/appearance";
import { useLanguage } from "@/components/localization/language";
import { ButtonSurface,Icon,useFitStyles } from "@/components/ui/primitives";
import { useReduceMotion } from "@/components/a11y/system";
import { FitMascotIdle } from "@/modules/health/components/fit-mascot-activity";


// nnkienn: một đoạn tiến độ chuỗi bài, đoạn hiện tại tự lấp đầy khi vào bài
export function TrackStep({ state, water }: { state?: "done" | "current"; water: boolean }) {
  const { theme } = useFitAppearance();
  const reduce = useReduceMotion();
  const [fill] = useState(() => new Animated.Value(state === "done" ? 1 : 0));
  useEffect(() => {
    if (!state) return;
    if (reduce || state === "done") { fill.setValue(1); return; }
    const motion = Animated.timing(fill, { toValue: 1, duration: 600, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    motion.start();
    return () => motion.stop();
  }, [fill, reduce, state]);
  return <View style={{ flex: 1, height: 6, borderRadius: 3, overflow: "hidden", backgroundColor: water ? theme.waterSoft : theme.track }}>
    <Animated.View style={{ flex: 1, borderRadius: 3, backgroundColor: water ? theme.water : theme.primary, transformOrigin: "left", transform: [{ scaleX: fill }] }} />
  </View>;
}

// nnkienn: số hiệp đã xong kèm chấm, chấm vừa ghi nảy lên
export function SetTracker({ label, done, planned = 0, format }: { label: string; done: number; planned?: number; format: (value: number) => string }) {
  const { theme } = useFitAppearance();
  const total = Math.max(planned, done);
  return <View style={{ gap: 12, padding: 16, borderRadius: 18, backgroundColor: theme.raised, borderWidth: 1, borderColor: theme.border }}
    accessible accessibilityLabel={`${label} ${format(done)}${planned ? `/${format(planned)}` : ""}`}>
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
      <Text style={{ color: theme.muted, fontSize: 15, fontWeight: "700" }}>{label}</Text>
      <Text style={{ color: theme.text, fontSize: 44, fontWeight: "700", fontVariant: ["tabular-nums"] }}>
        {format(done)}{!!planned && <Text style={{ color: theme.muted, fontSize: 17, fontWeight: "700" }}>/{format(planned)}</Text>}
      </Text>
    </View>
    {total > 0 && <View style={{ flexDirection: "row", gap: 7 }}>
      {Array.from({ length: total }, (_, index) => <SetDot key={index} done={index < done} />)}
    </View>}
  </View>;
}

// nnkienn: làm nổi bật lượt vừa ghi theo cài đặt giảm chuyển động
function SetDot({ done }: { done: boolean }) {
  const { theme } = useFitAppearance();
  const reduce = useReduceMotion();
  const [scale] = useState(() => new Animated.Value(1));
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (!done || reduce) return;
    scale.setValue(.3);
    const motion = Animated.spring(scale, { toValue: 1, friction: 4, tension: 160, useNativeDriver: true });
    motion.start();
    return () => motion.stop();
  }, [done, reduce, scale]);
  return <Animated.View style={{ flex: 1, maxWidth: 56, height: 10, borderRadius: 5,
    backgroundColor: done ? theme.primary : theme.track, transform: [{ scale }] }} />;
}

// nnkienn: đồng hồ nghỉ đọc số theo thời điểm máy chủ, viền xanh đứng yên
export function RestClock({ time, simple = false }: { time: string; simple?: boolean }) {
  const { theme } = useFitAppearance();
  const styles = useFitStyles();
  const { t } = useLanguage();
  const { fontScale } = useWindowDimensions();
  const circular = fontScale <= 1.2;
  const diameter = 236 + Math.max(0, (fontScale - 1) * 120);
  const timeStyle = { color: theme.waterStrong, fontSize: circular && time.length === 5 ? 64 : 40, fontWeight: "700",
    fontVariant: ["tabular-nums"] } as const;
  return <View style={[
    { alignSelf: "center", alignItems: "center", justifyContent: "center", marginVertical: 8 },
    circular && { width: diameter, aspectRatio: 1, borderWidth: 8, borderRadius: diameter / 2, borderColor: theme.water,
      outlineColor: theme.waterSoft, outlineWidth: 4, outlineStyle: "solid" },
  ]}>
    <Text accessibilityRole="header" style={simple ? styles.simpleBody : styles.muted}>{t.workout.rest}</Text>
    {circular && time.length === 5 ? <View accessible accessibilityLabel={time} style={{ flexDirection: "row" }}>
      {/* nnkienn: Lexend không có glyph tabular nên mỗi chữ số đồng hồ dùng cùng bề rộng */}
      {[...time].map((digit, index) => <Text key={index} style={[timeStyle, {
        width: (digit === ":" ? 18 : 44) * fontScale, textAlign: "center",
      }]}>{digit}</Text>)}
    </View> : <Text style={timeStyle}>{time}</Text>}
  </View>;
}

// nnkienn: ô mức mệt có thước cường độ ba vạch
export function EffortTile({ level, label, checked, disabled, onPress }: {
  level: 1 | 2 | 3; label: string; checked: boolean; disabled: boolean; onPress: () => void;
}) {
  const { theme } = useFitAppearance();
  const color = level === 3 ? theme.energy : theme.progress;
  return <ButtonSurface accessibilityRole="radio" accessibilityState={{ checked }} accessibilityLabel={label} onPress={onPress} disabled={disabled}
    style={{ flexDirection: "row", alignItems: "center", gap: 14, minHeight: 64, paddingHorizontal: 16, borderRadius: 20, borderWidth: 2,
      borderColor: checked ? theme.primary : theme.border, backgroundColor: checked ? theme.soft : theme.raised }}>
    <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 4, height: 28 }}>
      {[40, 70, 100].map((height, index) => <View key={height}
        style={{ width: 8, height: `${height}%`, borderRadius: 4, backgroundColor: index < level ? color : theme.track }} />)}
    </View>
    <Text style={{ color: checked ? theme.primaryStrong : theme.text, fontSize: 17, fontWeight: "700" }}>{label}</Text>
  </ButtonSurface>;
}

// nnkienn: linh vật nảy một lần khi hoàn tất, số hiệp giữ nguyên từ API
export function DoneBadge({ total, label, simple = false }: { total: string; label: string; simple?: boolean }) {
  const { theme } = useFitAppearance();
  const styles = useFitStyles();
  return <View style={{ alignItems: "center", gap: 8 }} accessible accessibilityLabel={`${label} ${total}`}>
    <FitMascotIdle size={92} celebrate />
    <Text style={{ color: theme.text, fontSize: 56, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{total}</Text>
    <Text style={simple ? styles.simpleBody : styles.body}>{label}</Text>
  </View>;
}

// nnkienn: các lựa chọn có tên, vai trò và trạng thái đọc được trên thiết bị
export function WorkoutChoice({ label, checked, large, onPress, disabled }: {
  label: string; checked: boolean; large: boolean; onPress: () => void; disabled: boolean;
}) {
  const { theme } = useFitAppearance();
  const styles = useFitStyles();
  return <ButtonSurface accessibilityRole="radio" accessibilityState={{ checked }}
    onPress={onPress} disabled={disabled} style={[styles.row, {
      minHeight: large ? theme.buttonLargeHeight : theme.buttonHeight, padding: 9, alignItems: "center",
      flexDirection: "row", gap: 8, borderWidth: 1.5,
      borderColor: checked ? theme.primaryStrong : theme.inputBorder,
      backgroundColor: checked ? theme.soft : theme.surface,
    }]}>
    <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: theme.text,
      alignItems: "center", justifyContent: "center" }}>
      {checked && <Icon name="check" size={16} color={theme.text} />}
    </View>
    <Text style={[large ? styles.simpleBody : styles.body, { flex: 1 }]}>{label}</Text>
  </ButtonSurface>;
}
