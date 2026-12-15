import { notificationAsync, NotificationFeedbackType } from "expo-haptics";
import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Image, StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Path } from "react-native-svg";
import { apiData, habitTreeStripLine, habitTreeView, weeklyGardenView, treeApple, treeArt, treeCan, treeDone, treeDrops, treeViewBox,
  type components, type FitTheme, type TreeShape } from "@nyxara-fit/shared";
import { nativeApi, nativeError } from "@/client/api";
import { useReduceMotion } from "@/components/a11y/system";
import { useLanguage } from "@/components/localization/language";
import { openFitCoach } from "@/components/navigation/fit-tab-bar";
import { useFitAppearance, useThemeStyle } from "@/components/ui/appearance";
import { Button, ButtonSurface, dawnGradient, energyGradient, Icon, Notice, useFitStyles } from "@/components/ui/primitives";
import { Text } from "@/components/ui/typography";
import { fitMascot } from "@/modules/health/components/fit-mascot-activity";

type HabitTree = components["schemas"]["HabitTree"];
export type QuickWater = { amount: number; busy: boolean; error: string; onAdd: () => void };

const viewBox = `0 0 ${treeViewBox.width} ${treeViewBox.height}`;
const ringLength = 2 * Math.PI * 19;

// nnkienn: vườn nhỏ — vẽ một hình trong bộ hình dùng chung với web
function Shape({ shape }: { shape: TreeShape }) {
  return shape.kind === "circle" ? <Circle cx={shape.cx} cy={shape.cy} r={shape.r} fill={shape.fill} />
    : <Path d={shape.d} fill={shape.fill} stroke={shape.stroke} strokeWidth={shape.width} strokeLinecap="round" />;
}

const shapes = (list: TreeShape[]) => list.map((shape, i) => <Shape key={i} shape={shape} />);

// nnkienn: vườn nhỏ — đọc cây do backend tính; version đổi thì tải lại, chưa có version thì chưa gọi
export function useHabitTree(version: unknown) {
  const { t } = useLanguage();
  const [tree, setTree] = useState<HabitTree>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (version === undefined) return;
    const controller = new AbortController();
    setError("");
    void nativeApi.GET("/habit-tree", { signal: controller.signal }).then(apiData).then(next => {
      if (!controller.signal.aborted) setTree(next);
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted) setError(nativeError(failure, { sessionExpired: t.sessionExpired, error: t.habitTree.loadError }));
    });
    return () => controller.abort();
  }, [version, attempt, t]);
  const retry = useCallback(() => setAttempt(current => current + 1), []);
  return { tree, setTree, error, retry };
}

// nnkienn: hậu cảnh đứng yên khi cây tiền cảnh lớn lên
function TreeArt({ tree, label, watering = false, height, quiet }: {
  tree: HabitTree | components["schemas"]["GardenProgress"]; label?: string; watering?: boolean; height: number; quiet: boolean;
}) {
  const reduce = useReduceMotion() || quiet;
  const [grow] = useState(() => new Animated.Value(1));
  const [pour] = useState(() => new Animated.Value(0));
  const shown = useRef(tree.stage_index);
  const { background, plant, pot } = treeArt(tree.stage_index, "mood" in tree ? tree.mood : "happy",
    tree.mature_tree_count, tree.story_key, quiet ? { scene: tree.scene } : tree);
  useEffect(() => {
    if (shown.current === tree.stage_index) return;
    shown.current = tree.stage_index;
    if (reduce) return;
    grow.setValue(.82);
    Animated.timing(grow, { toValue: 1, duration: 600, easing: Easing.bezier(.2, 0, 0, 1), useNativeDriver: true }).start();
  }, [tree.stage_index, reduce, grow]);
  useEffect(() => {
    if (reduce || !watering) return;
    pour.setValue(0);
    Animated.timing(pour, { toValue: 1, duration: 1200, easing: Easing.bezier(.2, 0, 0, 1), useNativeDriver: true }).start();
  }, [watering, pour, reduce]);
  return <View accessible={!!label} accessibilityRole={label ? "image" : undefined} accessibilityLabel={label}
    importantForAccessibility={label ? "yes" : "no-hide-descendants"}
    style={{ height, aspectRatio: treeViewBox.width / treeViewBox.height, alignSelf: "center", marginTop: label ? "auto" : 0 }}>
    <Svg style={StyleSheet.absoluteFill} viewBox={viewBox}>{shapes(background)}</Svg>
    <Animated.View style={[StyleSheet.absoluteFill, !reduce && { opacity: grow, transform: [{ scale: grow }] }]}>
      <Svg width="100%" height="100%" viewBox={viewBox}>{shapes(plant)}</Svg>
    </Animated.View>
    <Svg style={StyleSheet.absoluteFill} viewBox={viewBox}>
      {shapes(pot)}
    </Svg>
    {watering && !reduce && <Animated.View style={[StyleSheet.absoluteFill, {
      opacity: pour.interpolate({ inputRange: [0, .2, .85, 1], outputRange: [0, 1, 1, 0] }),
      transform: [{ rotate: pour.interpolate({ inputRange: [0, .4, .85, 1], outputRange: ["0deg", "-8deg", "-8deg", "0deg"] }) }],
    }]}>
      <Svg width="100%" height="100%" viewBox={viewBox}>{shapes(treeCan)}{shapes(treeDrops)}</Svg>
    </Animated.View>}
  </View>;
}

// nnkienn: vườn nhỏ — Fit chào một lần rồi đứng yên (dưới 5 giây), trang trí vì bong bóng đã nói thay
function BouncingFit({ inline = false, quiet, active }: { inline?: boolean; quiet: boolean; active: boolean }) {
  const reduce = useReduceMotion() || quiet;
  const [beat] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduce) return;
    const wave = Animated.timing(beat, { toValue: 1, duration: 2800, delay: 300, easing: Easing.inOut(Easing.sin), useNativeDriver: true });
    wave.start();
    return () => { wave.stop(); beat.setValue(0); };
  }, [reduce, beat]);
  const lift = beat.interpolate({ inputRange: [0, .25, .5, .75, 1], outputRange: [0, -6, 0, -6, 0] });
  const tilt = beat.interpolate({ inputRange: [0, .25, .5, .75, 1], outputRange: ["0deg", "-4deg", "0deg", "4deg", "0deg"] });
  return <Animated.Image source={fitMascot} accessible={false} importantForAccessibility="no"
    style={[inline ? look.fitInline : look.fit, active && look.smallFit, { transform: [{ translateY: lift }, { rotate: tilt }] }]} />;
}

const look = StyleSheet.create({
  fit: { position: "absolute", right: 14, bottom: 14, width: 56, height: 51, resizeMode: "contain" },
  smallFit: { width: 34, height: 31 },
  fitInline: { alignSelf: "flex-end", width: 56, height: 51, resizeMode: "contain" },
});

// nnkienn: vườn nhỏ — vòng tiến độ của một việc; xong thì vòng kín màu lá và hiện dấu tích
function TaskRing({ progress, done, color, icon }: { progress: number; done: boolean; color: string; icon: "water" | "meal" | "workout" }) {
  const { theme } = useFitAppearance();
  const ring = done ? treeDone : color;
  const filled = done ? 1 : progress;
  return <View style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
    <Svg style={StyleSheet.absoluteFill} viewBox="0 0 44 44">
      <Circle cx={22} cy={22} r={19} stroke={theme.track} strokeWidth={4} fill="none" />
      {filled > 0 && <Circle cx={22} cy={22} r={19} stroke={ring} strokeWidth={4} fill="none" strokeLinecap="round"
        strokeDasharray={`${ringLength}`} strokeDashoffset={ringLength * (1 - filled)} rotation={-90} origin="22, 22" />}
    </Svg>
    <Icon name={done ? "check" : icon} size={20} color={ring} />
  </View>;
}

// nnkienn: vườn nhỏ — cảnh cây, ba việc làm ngay tại chỗ, hành trình 6 mốc gấp lại; Đơn giản chỉ giữ truyện và một nút
export function HabitTreeCard({ state, simple = false, active = false, caution = false, quickWater }: {
  state: ReturnType<typeof useHabitTree>; simple?: boolean; active?: boolean; caution?: boolean; quickWater?: QuickWater;
}) {
  const { t, locale } = useLanguage();
  const copy = t.habitTree;
  const styles = useFitStyles();
  const ui = useThemeStyle(createStyles);
  const { theme } = useFitAppearance();
  const reduce = useReduceMotion();
  const { width, fontScale } = useWindowDimensions();
  const { left, right } = useSafeAreaInsets();
  const narrow = width - left - right < 360;
  const largeText = fontScale > 1.3;
  const { tree, setTree, error, retry } = state;
  const [saving, setSaving] = useState(false);
  const [watering, setWatering] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [showPath, setShowPath] = useState(false);
  const busy = saving || watering;
  const number = new Intl.NumberFormat(locale);

  const view = tree && habitTreeView(t, locale, tree);
  const quiet = caution || !!view?.quiet;

  // nnkienn: không rung hay chạy hiệu ứng khi có cảnh báo
  async function water() {
    if (!view || busy) return;
    setSaving(true);
    setSaveError("");
    try {
      const next = apiData(await nativeApi.POST("/habit-tree/water"));
      const grown = view.grew(next);
      if (!quiet) void notificationAsync(NotificationFeedbackType.Success);
      setWatering(!reduce && !quiet);
      setTimeout(() => {
        setWatering(false);
        setTree(next);
        AccessibilityInfo.announceForAccessibility(grown || copy.thanks);
      }, reduce || quiet ? 0 : 1200);
    } catch (failure) {
      setSaveError(nativeError(failure, { sessionExpired: t.sessionExpired, error: copy.waterError }));
      retry();
    } finally {
      setSaving(false);
    }
  }

  const icons = { water: "water", meals: "meal", workout: "workout" } as const;
  const colors = { water: theme.water, meals: theme.carbs, workout: theme.energy };
  // nnkienn: giữ nút ghi nước cả khi đủ mốc hoặc vườn chưa tải được
  const action = (key: "water" | "meals" | "workout") => key === "water"
    ? quickWater && <ButtonSurface style={ui.quick} disabled={quickWater.busy} accessibilityState={{ busy: quickWater.busy }}
      accessibilityLabel={t.dashboard.waterQuickAdd.replace("{amount}", number.format(quickWater.amount))} onPress={quickWater.onAdd}>
      <Icon name="plus" size={14} color={theme.accentText} />
      <Text style={ui.quickText}>{t.dashboard.waterQuickAmount.replace("{amount}", number.format(quickWater.amount))}</Text>
    </ButtonSurface>
    : <ButtonSurface style={ui.quick} accessibilityRole="link" onPress={() => router.navigate(key === "meals" ? "/journal" : "/workout")}>
      <Text style={ui.quickText}>{key === "meals" ? copy.logMeal : copy.train}</Text>
    </ButtonSurface>;

  if (!tree || !view) return <View style={[ui.card, ui.loading]}>
    <Text accessibilityRole="header" style={[ui.title, simple && ui.simpleChip]}>{copy.title}</Text>
    {action("water")}
    {!!quickWater?.error && <Notice text={quickWater.error} alert />}
    {error ? <><Notice text={error} alert large={simple} /><Button title={t.retry} variant="secondary" large={simple} onPress={retry} /></>
      : <View style={ui.skeleton} accessible accessibilityRole="progressbar" accessibilityLabel={t.loading} />}
  </View>;

  const bubble = <View style={ui.bubble}>
    <Text style={[ui.chapter, simple && styles.simpleBody]}>{view.chapter}</Text>
    {view.lines.map(line => <Text key={line.text} style={simple ? styles.simpleBody : ui.compactBubble}>
      <Text style={{ fontWeight: "700" }}>{line.speaker}</Text> · {line.text}
    </Text>)}
  </View>;
  // nnkienn: mỗi hàng có ba mốc khi bề rộng hoặc cỡ chữ đòi hỏi thêm chỗ
  const wrapPath = narrow || largeText;
  const path = <View style={[ui.path, wrapPath && ui.pathWrap]} accessibilityRole="list" accessibilityLabel={copy.pathLabel}>
    {!wrapPath && <View style={ui.pathLine} />}
    {view.path.map(step => <View key={step.key} style={[ui.step, wrapPath && ui.stepWrapped]} accessible
      accessibilityLabel={step.state === "past" ? `${step.label}, ${copy.done}` : step.label}
      accessibilityState={{ selected: step.state === "now" }}>
      <View style={[ui.dot, step.state === "past" && ui.dotPast, step.state === "now" && ui.dotNow]}>
        {step.state === "past" ? <Icon name="check" size={16} color={theme.onBrand} />
          : step.key === "fruit" && <Svg width={20} height={20} viewBox="0 0 24 24">{shapes(treeApple)}</Svg>}
      </View>
      <Text style={[ui.stepLabel, step.state === "now" && ui.stepNow]}>{step.label}</Text>
    </View>)}
  </View>;

  return <View style={ui.card}>
    <View style={[ui.scene, !simple && ui.compactScene, !simple && largeText && ui.stackedScene]}>
      <View style={ui.hill} />
      {/* nnkienn: dành chỗ cho bong bóng bằng cây nhỏ trên màn hẹp và xếp cột khi chữ lớn */}
      {simple ? <>
        <Text accessibilityRole="header" style={[ui.title, ui.simpleChip]}>{copy.title}</Text>
        {bubble}
        <TreeArt tree={tree} quiet={quiet} watering={watering} label={view.artLabel} height={200} />
        <BouncingFit quiet={quiet || active} active={active} />
      </> : <>
        <TreeArt tree={tree} quiet={quiet} watering={watering} label={view.artLabel} height={narrow || largeText ? 82 : 130} />
        <View style={[ui.sceneText, largeText && ui.fullSceneText]}>
          <Text accessibilityRole="header" style={ui.title}>{copy.title}</Text>
          {bubble}
          <BouncingFit quiet={quiet || active} active={active} inline />
        </View>
      </>}
    </View>
    <View style={ui.body}>
      <View style={{ gap: 4 }}>
        <Text style={[ui.stage, simple && styles.simpleBody]}>{view.stageLabel}</Text>
        <Text style={[ui.headline, simple && ui.simpleHeadline]}>{view.headline}</Text>
      </View>
      {!simple && <>
        <Text accessibilityRole="header" style={ui.tasksTitle}>{copy.goalsTitle} <Text style={styles.muted}>· {view.tasksLeft}</Text></Text>
        <View style={{ gap: 8 }}>
          {/* nnkienn: dành một hàng riêng cho nút khi cỡ chữ hệ thống lớn */}
          {view.items.map(item => <View key={item.key} style={[ui.task, item.done && ui.taskDone, largeText && ui.taskStacked]}>
            <View style={[ui.taskInfo, largeText && ui.taskInfoStacked]} accessible accessibilityLabel={`${item.label}. ${item.value}. ${item.done ? copy.done : copy.notDone}`}>
              <TaskRing progress={item.progress} done={item.done} color={colors[item.key]} icon={icons[item.key]} />
              <View style={{ flex: 1 }}>
                <Text style={ui.taskLabel}>{item.label}</Text>
                <Text style={styles.muted}>{item.value}</Text>
              </View>
            </View>
            {(!item.done || item.key === "water") && action(item.key)}
          </View>)}
        </View>
        {!!quickWater?.error && <Notice text={quickWater.error} alert />}
      </>}
      {tree.can_water ? <Button title={busy ? copy.watering : copy.action} busy={busy} large={simple} leadingIcon="water"
        minimumHeight={simple ? 72 : theme.buttonLargeHeight} style={simple ? undefined : energyGradient(theme)} onPress={water} />
        // nnkienn: vườn nhỏ — Tiêu chuẩn đã có câu hướng dẫn ở trên, chỉ hiện dòng trạng thái khi đã tưới hoặc cây ra táo
        : (simple || tree.watered_today || view.fruit) && <Text style={[ui.status, tree.watered_today && ui.statusDone, simple && styles.simpleBody]}>
          {simple && view.nextTask ? view.nextTask : view.status}
        </Text>}
      {view.fruit && !simple && <Button title={copy.talkToFit} variant="secondary" onPress={openFitCoach} />}
      {/* nnkienn: Hôm nay gọn — hành trình 6 mốc và câu hướng dẫn gấp lại, nhiệm vụ hôm nay đứng trước */}
      {!simple && <>
        <ButtonSurface style={ui.moreToggle} accessibilityState={{ expanded: showPath }} onPress={() => setShowPath(open => !open)}>
          <Text style={ui.quickText}>{showPath ? copy.hidePath : copy.pathLabel}</Text>
        </ButtonSurface>
        {showPath && <>
          <Text style={styles.muted}>{view.history}</Text>
          <Text style={styles.muted}>{copy.howTo}</Text>
          {path}
        </>}
      </>}
      {!!saveError && <Notice text={saveError} alert large={simple} />}
    </View>
  </View>;
}

// nnkienn: vườn nhỏ — dải cây ở đầu Nhật ký: ghi bữa hay nước xong thấy ngay cây phản hồi; tưới vẫn ở thẻ Hôm nay
export function HabitTreeStrip({ version }: { version: unknown }) {
  const { t, locale } = useLanguage();
  const copy = t.habitTree;
  const ui = useThemeStyle(createStyles);
  const { theme } = useFitAppearance();
  const { tree } = useHabitTree(version);
  // nnkienn: nhớ cây của lần tải trước để biết việc nào vừa xong; chỉ đọc to khi có thay đổi sau một lần ghi
  const [seen, setSeen] = useState<{ before?: HabitTree; now?: HabitTree }>({});
  if (tree !== seen.now) setSeen({ before: seen.now, now: tree });
  const line = tree ? habitTreeStripLine(t, locale, tree, seen.before) : "";
  useEffect(() => {
    if (seen.before && line) AccessibilityInfo.announceForAccessibility(line);
  }, [seen.before, line]);
  if (!tree) return null;
  const view = habitTreeView(t, locale, tree);
  return <View style={ui.strip}>
    <TreeArt tree={tree} quiet={view.quiet} height={52} />
    <View style={{ flex: 1, gap: 2 }}>
      <View style={ui.stripTop}>
        <Text accessibilityRole="header" style={[ui.stage, { flex: 1 }]}>{copy.title} <Text style={ui.stripLeft}>· {view.tasksLeft}</Text></Text>
        <ButtonSurface accessibilityRole="link" onPress={() => router.navigate("/")}
          style={[ui.quick, ui.stripLink, tree.can_water && { ...energyGradient(theme), borderWidth: 0 }]}>
          <Text style={[ui.quickText, tree.can_water && { color: theme.onBrand }]}>{tree.can_water ? copy.waterNow : copy.seeGarden}</Text>
        </ButtonSurface>
      </View>
      <Text style={ui.stripLine}>{line}</Text>
    </View>
  </View>;
}

// nnkienn: vườn nhỏ — trời bình minh, đồi hồng, chip → bong bóng → cây xếp theo dòng nên không đè nhau
const createStyles = (theme: FitTheme) => StyleSheet.create({
  card: { backgroundColor: theme.surface, borderRadius: theme.radius, overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth, borderColor: theme.surfaceBorder,
    shadowColor: theme.ink, shadowOpacity: .06, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  loading: { padding: 20, gap: 12 },
  scene: { padding: 16, paddingBottom: 18, gap: 10, alignItems: "flex-start", overflow: "hidden",
    backgroundColor: theme.dawnMid, backgroundImage: `linear-gradient(180deg, ${theme.dawnTo}, ${theme.dawnMid} 62%, ${theme.dawnFrom})` },
  hill: { position: "absolute", left: "-20%", right: "-20%", bottom: -70, height: 140, borderRadius: 999, backgroundColor: theme.mascotGlow },
  title: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: theme.buttonRadius, overflow: "hidden",
    backgroundColor: theme.surface, color: theme.streak, fontWeight: "700", fontSize: 15 },
  simpleChip: { fontSize: 27, color: theme.text },
  bubble: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18, borderBottomLeftRadius: 6,
    gap: 5, backgroundColor: theme.surface, alignSelf: "stretch" },
  chapter: { color: theme.waterStrong, fontSize: 16, fontWeight: "700" },
  compactScene: { flexDirection: "row", alignItems: "flex-end", gap: 12, padding: 14 },
  // nnkienn: văn bản trong cảnh dùng toàn chiều ngang khi xếp cột
  stackedScene: { flexDirection: "column" },
  sceneText: { flex: 1, minWidth: 0, gap: 8, alignItems: "flex-start", alignSelf: "stretch" },
  fullSceneText: { flex: 0 },
  compactBubble: { color: theme.text, fontSize: 15, lineHeight: 21 },
  moreToggle: { minHeight: 44, alignItems: "flex-start", justifyContent: "center", backgroundColor: "transparent" },
  body: { padding: 20, gap: 16 },
  stage: { color: theme.streak, fontWeight: "700", fontSize: 14 },
  headline: { color: theme.text, fontSize: 22, lineHeight: 28, fontWeight: "700" },
  simpleHeadline: { fontSize: 27, lineHeight: 36 },
  path: { flexDirection: "row" },
  // nnkienn: mốc hành trình có đủ chỗ xuống dòng trên màn hẹp
  pathWrap: { flexWrap: "wrap", rowGap: 10 },
  pathLine: { position: "absolute", left: "8%", right: "8%", top: 14, height: 4, borderRadius: 2, backgroundColor: theme.track },
  step: { flex: 1, alignItems: "center", gap: 6 },
  // nnkienn: mỗi mốc chiếm một phần ba hàng khi hành trình được xếp lại
  stepWrapped: { flex: 0, width: "33.33%" },
  dot: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: theme.muted, backgroundColor: theme.surface,
    alignItems: "center", justifyContent: "center" },
  dotPast: { borderColor: treeDone, backgroundColor: treeDone },
  dotNow: { borderWidth: 4, borderColor: theme.primaryBright },
  stepLabel: { color: theme.muted, fontSize: 12, lineHeight: 15, fontWeight: "600", textAlign: "center" },
  stepNow: { color: theme.streak },
  tasksTitle: { color: theme.text, fontSize: 16, fontWeight: "700" },
  task: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 64, paddingVertical: 10, paddingLeft: 12, paddingRight: 10,
    borderRadius: Math.max(10, theme.radius - 20), backgroundColor: theme.soft },
  taskDone: { backgroundColor: `${treeDone}17` },
  taskInfo: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
  // nnkienn: nút và nhãn việc giữ đủ chiều rộng khi chữ lớn
  taskStacked: { flexDirection: "column", alignItems: "stretch" },
  taskInfoStacked: { flex: 0 },
  taskLabel: { color: theme.text, fontSize: 16, fontWeight: "700" },
  // nnkienn: giữ biểu tượng ghi nước cạnh lượng nước trong nút
  quick: { minHeight: 44, paddingHorizontal: 16, borderRadius: theme.buttonRadius, borderWidth: 1.5, borderColor: theme.accentOutline,
    backgroundColor: theme.surface, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4 },
  quickText: { color: theme.accentText, fontWeight: "600", fontSize: 15, fontVariant: ["tabular-nums"] },
  status: { color: theme.muted, fontSize: 15, textAlign: "center" },
  statusDone: { color: theme.text, fontWeight: "600" },
  skeleton: { minHeight: 240, borderRadius: 16, backgroundColor: theme.raised },
  strip: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth, borderColor: theme.surfaceBorder, backgroundColor: theme.dawnMid,
    backgroundImage: `linear-gradient(135deg, ${theme.dawnTo}, ${theme.dawnMid} 55%, ${theme.dawnFrom})` },
  stripTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  stripLeft: { color: theme.muted, fontWeight: "600" },
  stripLink: { minHeight: 40, paddingHorizontal: 14 },
  stripLine: { color: theme.text, fontSize: 15, lineHeight: 21, fontWeight: "600" },
});

// nnkienn: kể lại chương truyện và kết quả chăm cây của đúng tuần
export function WeeklyGarden({ summary }: { summary: components["schemas"]["WeeklySummary"] }) {
  const { t, locale } = useLanguage();
  const { theme } = useFitAppearance();
  const styles = useFitStyles();
  const view = weeklyGardenView(t, locale, summary);
  if (!view) return null;
  return <View style={[styles.panel, dawnGradient(theme)]}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <View style={{ flex: 1, gap: 6 }}>
        <Text style={styles.muted}>{t.habitTree.title}</Text>
        <Text accessibilityRole="header" style={styles.header}>{view.story.title}</Text>
        <Text style={styles.body}>{view.speaker} · {view.story.line}</Text>
      </View>
      <TreeArt tree={view.garden} height={100} quiet />
    </View>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 18, backgroundColor: theme.surface }}>
      <Image source={fitMascot} accessibilityLabel={t.habitTree.speakers.fit} style={{ width: 44, height: 44 }} />
      <Text style={[styles.body, { flex: 1 }]}>{view.message}</Text>
    </View>
  </View>;
}
