import { notificationAsync, NotificationFeedbackType } from "expo-haptics";
import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, G, Path } from "react-native-svg";
import { apiData, habitTreeStripLine, habitTreeView, treeApple, treeArt, treeCan, treeDone, treeDrops, treeTears, treeViewBox,
  type components, type FitTheme, type TreeShape } from "@nyxara-fit/shared";
import { nativeApi, nativeError } from "@/client/api";
import { useReduceMotion } from "@/components/a11y/system";
import { useLanguage } from "@/components/localization/language";
import { openFitCoach } from "@/components/navigation/fit-tab-bar";
import { useFitAppearance, useThemeStyle } from "@/components/ui/appearance";
import { Button, ButtonSurface, energyGradient, Icon, Notice, useFitStyles } from "@/components/ui/primitives";
import { Text } from "@/components/ui/typography";
import { fitMascot } from "@/modules/health/components/fit-mascot-activity";

type HabitTree = components["schemas"]["HabitTree"];
export type QuickWater = { amount: number; busy: boolean; error: string; onAdd: () => void };

const AnimatedG = Animated.createAnimatedComponent(G);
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

// nnkienn: vườn nhỏ — chậu có mặt; cây chỉ mọc lại khi lên mốc, nước mắt rơi 3 lần rồi đứng yên, bình tưới khi đang tưới;
// không có nhãn thì chỉ để trang trí
function TreeArt({ tree, label, watering = false, height }: { tree: HabitTree; label?: string; watering?: boolean; height: number }) {
  const reduce = useReduceMotion();
  const [grow] = useState(() => new Animated.Value(1));
  const [tear] = useState(() => new Animated.Value(1));
  const [pour] = useState(() => new Animated.Value(0));
  const shown = useRef(tree.stage);
  const { plant, pot } = treeArt(tree.stage_index, tree.mood);
  useEffect(() => {
    if (shown.current === tree.stage) return;
    shown.current = tree.stage;
    if (reduce) return;
    grow.setValue(.82);
    Animated.timing(grow, { toValue: 1, duration: 600, easing: Easing.bezier(.2, 0, 0, 1), useNativeDriver: true }).start();
  }, [tree.stage, reduce, grow]);
  useEffect(() => {
    if (reduce || tree.mood !== "crying") return;
    tear.setValue(0);
    const drip = Animated.loop(Animated.timing(tear, { toValue: 1, duration: 1600, easing: Easing.in(Easing.quad), useNativeDriver: true }), { iterations: 3 });
    drip.start(() => tear.setValue(1));
    return () => { drip.stop(); tear.setValue(1); };
  }, [tree.mood, reduce, tear]);
  useEffect(() => {
    if (!watering) return;
    pour.setValue(0);
    Animated.timing(pour, { toValue: 1, duration: 1200, easing: Easing.bezier(.2, 0, 0, 1), useNativeDriver: true }).start();
  }, [watering, pour]);
  return <View accessible={!!label} accessibilityRole={label ? "image" : undefined} accessibilityLabel={label}
    importantForAccessibility={label ? "yes" : "no-hide-descendants"}
    style={{ height, aspectRatio: treeViewBox.width / treeViewBox.height, alignSelf: "center", marginTop: label ? "auto" : 0 }}>
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: grow, transform: [{ scale: grow }] }]}>
      <Svg width="100%" height="100%" viewBox={viewBox}>{shapes(plant)}</Svg>
    </Animated.View>
    <Svg style={StyleSheet.absoluteFill} viewBox={viewBox}>
      {shapes(pot)}
      {tree.mood === "crying" && <AnimatedG opacity={tear.interpolate({ inputRange: [0, .25, 1], outputRange: [0, 1, 1] })}>
        {shapes(treeTears)}
      </AnimatedG>}
    </Svg>
    {watering && <Animated.View style={[StyleSheet.absoluteFill, {
      opacity: pour.interpolate({ inputRange: [0, .2, .85, 1], outputRange: [0, 1, 1, 0] }),
      transform: [{ rotate: pour.interpolate({ inputRange: [0, .4, .85, 1], outputRange: ["0deg", "-8deg", "-8deg", "0deg"] }) }],
    }]}>
      <Svg width="100%" height="100%" viewBox={viewBox}>{shapes(treeCan)}{shapes(treeDrops)}</Svg>
    </Animated.View>}
  </View>;
}

// nnkienn: vườn nhỏ — Fit chào một lần rồi đứng yên (dưới 5 giây), trang trí vì bong bóng đã nói thay
function BouncingFit({ inline = false }: { inline?: boolean }) {
  const reduce = useReduceMotion();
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
    style={[inline ? look.fitInline : look.fit, { transform: [{ translateY: lift }, { rotate: tilt }] }]} />;
}

const look = StyleSheet.create({
  fit: { position: "absolute", right: 14, bottom: 14, width: 88, height: 80, resizeMode: "contain" },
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

// nnkienn: vườn nhỏ — cảnh cây, ba việc làm ngay tại chỗ, hành trình 6 mốc gấp lại; Đơn giản chỉ giữ cây, một câu và một nút
export function HabitTreeCard({ state, simple = false, quickWater }: {
  state: ReturnType<typeof useHabitTree>; simple?: boolean; quickWater?: QuickWater;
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
  const [grew, setGrew] = useState("");
  const [showPath, setShowPath] = useState(false);
  const busy = saving || watering;
  const number = new Intl.NumberFormat(locale);

  async function water() {
    if (!tree || busy) return;
    setSaving(true);
    setSaveError("");
    try {
      const next = apiData(await nativeApi.POST("/habit-tree/water"));
      const grown = habitTreeView(t, locale, tree).grew(next);
      void notificationAsync(NotificationFeedbackType.Success);
      setWatering(!reduce);
      setTimeout(() => {
        setWatering(false);
        setTree(next);
        setGrew(grown);
        AccessibilityInfo.announceForAccessibility(grown || copy.thanks);
      }, reduce ? 0 : 1200);
    } catch (failure) {
      setSaveError(nativeError(failure, { sessionExpired: t.sessionExpired, error: copy.waterError }));
      retry();
    } finally {
      setSaving(false);
    }
  }

  if (!tree) return <View style={[ui.card, ui.loading]}>
    <Text accessibilityRole="header" style={[ui.title, simple && ui.simpleChip]}>{copy.title}</Text>
    {error ? <><Notice text={error} alert large={simple} /><Button title={t.retry} variant="secondary" large={simple} onPress={retry} /></>
      : <View style={ui.skeleton} accessible accessibilityRole="progressbar" accessibilityLabel={t.loading} />}
  </View>;

  const view = habitTreeView(t, locale, tree);
  const fitBubble = view.fitSpeaks && !grew;
  const icons = { water: "water", meals: "meal", workout: "workout" } as const;
  const colors = { water: theme.water, meals: theme.carbs, workout: theme.energy };
  // nnkienn: mỗi việc chưa xong có lối làm ngay: ghi một ly nước tại chỗ, mở Nhật ký hoặc buổi tập
  const action = (key: "water" | "meals" | "workout") => key === "water"
    ? quickWater && <ButtonSurface style={ui.quick} disabled={quickWater.busy} accessibilityState={{ busy: quickWater.busy }}
      accessibilityLabel={t.dashboard.waterQuickAdd.replace("{amount}", number.format(quickWater.amount))} onPress={quickWater.onAdd}>
      <Icon name="plus" size={14} color={theme.accentText} />
      <Text style={ui.quickText}>{t.dashboard.waterQuickAmount.replace("{amount}", number.format(quickWater.amount))}</Text>
    </ButtonSurface>
    : <ButtonSurface style={ui.quick} accessibilityRole="link" onPress={() => router.navigate(key === "meals" ? "/journal" : "/workout")}>
      <Text style={ui.quickText}>{key === "meals" ? copy.logMeal : copy.train}</Text>
    </ButtonSurface>;

  const bubble = <Text style={[ui.bubble, fitBubble && ui.fitBubble, tree.mood === "crying" && ui.sadBubble, simple && styles.simpleBody,
    !simple && ui.compactBubble]}>{grew || view.speech}</Text>;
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
    <View style={[ui.scene, tree.mood === "crying" && ui.sadScene, !simple && ui.compactScene, !simple && largeText && ui.stackedScene]}>
      <View style={ui.sun} />
      <View style={ui.hill} />
      {/* nnkienn: dành chỗ cho bong bóng bằng cây nhỏ trên màn hẹp và xếp cột khi chữ lớn */}
      {simple ? <>
        <Text accessibilityRole="header" style={[ui.title, ui.simpleChip]}>{copy.title}</Text>
        {bubble}
        <TreeArt tree={tree} watering={watering} label={view.artLabel} height={200} />
        {view.fitShown && <BouncingFit />}
      </> : <>
        <TreeArt tree={tree} watering={watering} label={view.artLabel} height={narrow || largeText ? 82 : 130} />
        <View style={[ui.sceneText, largeText && ui.fullSceneText]}>
          <Text accessibilityRole="header" style={ui.title}>{copy.title}</Text>
          {bubble}
          {view.fitShown && <BouncingFit inline />}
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
            {!item.done && action(item.key)}
          </View>)}
        </View>
        {!!quickWater?.error && <Notice text={quickWater.error} alert />}
      </>}
      {tree.can_water ? <Button title={busy ? copy.watering : copy.action} busy={busy} large={simple} leadingIcon="water"
        minimumHeight={simple ? 72 : theme.buttonLargeHeight} style={energyGradient(theme)} onPress={water} />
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
          {!view.fruit && <Text style={styles.muted}>{copy.howTo}</Text>}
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
    <TreeArt tree={tree} height={52} />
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
  sadScene: { backgroundImage: `linear-gradient(180deg, ${theme.waterSoft}, ${theme.dawnMid} 70%, ${theme.dawnFrom})` },
  sun: { position: "absolute", top: 34, right: 34, width: 56, height: 56, borderRadius: 28, backgroundColor: "#fff1c4", opacity: .9 },
  hill: { position: "absolute", left: "-20%", right: "-20%", bottom: -70, height: 140, borderRadius: 999, backgroundColor: theme.mascotGlow },
  title: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: theme.buttonRadius, overflow: "hidden",
    backgroundColor: theme.surface, color: theme.streak, fontWeight: "700", fontSize: 15 },
  simpleChip: { fontSize: 20 },
  bubble: { maxWidth: "82%", paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18, borderBottomLeftRadius: 6, overflow: "hidden",
    backgroundColor: theme.surface, color: theme.text, fontSize: 16, lineHeight: 22, fontWeight: "600" },
  fitBubble: { alignSelf: "flex-end", borderBottomLeftRadius: 18, borderBottomRightRadius: 6 },
  sadBubble: { backgroundColor: theme.waterSurface, color: theme.waterStrong },
  compactScene: { flexDirection: "row", alignItems: "flex-end", gap: 12, padding: 14 },
  // nnkienn: văn bản trong cảnh dùng toàn chiều ngang khi xếp cột
  stackedScene: { flexDirection: "column" },
  sceneText: { flex: 1, minWidth: 0, gap: 8, alignItems: "flex-start", alignSelf: "stretch" },
  fullSceneText: { flex: 0 },
  compactBubble: { maxWidth: "100%", fontSize: 15, lineHeight: 21 },
  moreToggle: { minHeight: 44, alignItems: "flex-start", justifyContent: "center", backgroundColor: "transparent" },
  body: { padding: 20, gap: 16 },
  stage: { color: theme.streak, fontWeight: "700", fontSize: 14 },
  headline: { color: theme.text, fontSize: 22, lineHeight: 28, fontWeight: "700" },
  simpleHeadline: { fontSize: 24, lineHeight: 32 },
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
