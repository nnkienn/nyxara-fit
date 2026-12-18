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
    tree.mature_tree_count, tree.scene, quiet ? undefined : tree.props);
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

export type HabitTreeState = {
  tree?: HabitTree;
  setTree: (next: HabitTree) => void;
  error: string;
  retry: () => void;
};

// nnkienn: vườn nhỏ — cảnh cây, ba việc làm ngay tại chỗ, hành trình 6 mốc gấp lại; Đơn giản chỉ giữ truyện và một nút
export function HabitTreeCard({ state, simple = false, active = false, caution = false, quickWater }: {
  state: HabitTreeState; simple?: boolean; active?: boolean; caution?: boolean; quickWater?: QuickWater;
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

  const singleSpeaker = view.lines.every(line => line.speaker === view.lines[0]?.speaker) ? view.lines[0]?.speaker : undefined;
  const bubble = <View style={ui.bubble}>
    <View style={ui.bubbleHead}>
      <Text style={[ui.chapter, simple && styles.simpleBody]}>{view.chapter}</Text>
      {singleSpeaker && !simple && <View style={ui.speakerBadge}>
        <Text style={ui.speakerText}>{singleSpeaker}</Text>
      </View>}
    </View>
    <View style={{ gap: 8 }}>
      {view.lines.map((line, index) => {
        const returningLine = tree.returning && index === 0 && view.lines.length > 1;
        const showSpeaker = simple || (!singleSpeaker && (index === 0 || view.lines[index - 1]?.speaker !== line.speaker));
        if (returningLine) {
          return <View key={line.text} style={ui.returningBox}>
            <Text style={simple ? styles.simpleBody : ui.returningText}>
              {showSpeaker && <Text style={{ fontWeight: "700", color: theme.text }}>{line.speaker} · </Text>}
              {line.text}
            </Text>
          </View>;
        }
        return <Text key={line.text} style={simple ? styles.simpleBody : ui.compactBubble}>
          {showSpeaker && <Text style={{ fontWeight: "700", color: theme.text }}>{line.speaker} · </Text>}
          {line.text}
        </Text>;
      })}
    </View>
  </View>;
  // nnkienn: chỉ xuống hai hàng khi cỡ chữ hệ thống rất lớn để giữ trọn đường tiến độ 6 mốc
  const wrapPath = largeText;
  const pathRatio = Math.min(1, view.stageProgress);
  const path = <View style={[ui.path, wrapPath && ui.pathWrap]} accessibilityRole="list" accessibilityLabel={copy.pathLabel}>
    {!wrapPath && <View style={ui.pathLine}>
      <View style={[ui.pathFill, { width: `${pathRatio * 100}%` }]} />
    </View>}
    {view.path.map(step => <View key={step.key} style={[ui.step, wrapPath && ui.stepWrapped]} accessible
      accessibilityLabel={step.state === "past" ? `${step.label}, ${copy.done}` : step.label}
      accessibilityState={{ selected: step.state === "now" }}>
      <View style={[ui.dot, step.state === "past" && ui.dotPast, step.state === "now" && ui.dotNow]}>
        {step.state === "past" ? <Icon name="check" size={14} color={theme.onBrand} />
          : step.state === "now" ? <View style={ui.nowCore} />
            : step.key === "fruit" && <Svg width={18} height={18} viewBox="0 0 24 24">{shapes(treeApple)}</Svg>}
      </View>
      <Text style={[ui.stepLabel, step.state === "past" && ui.stepPast, step.state === "now" && ui.stepNow]}>{step.label}</Text>
    </View>)}
  </View>;

  return <View style={ui.card}>
    <View style={ui.scene}>
      <View style={ui.hill} />
      <Text accessibilityRole="header" style={[ui.title, simple && ui.simpleChip]}>{copy.title}</Text>
      <View style={ui.stageArt}>
        <TreeArt tree={tree} quiet={quiet} watering={watering} label={view.artLabel} height={simple ? 190 : 140} />
        <BouncingFit quiet={quiet || active} active={active} inline />
      </View>
      {bubble}
    </View>
    <View style={ui.body}>
      <View style={{ gap: 8, alignItems: "flex-start" }}>
        <View style={!simple && ui.stagePill}>
          <Text style={[ui.stage, simple && styles.simpleBody]}>{view.stageLabel}</Text>
        </View>
        <Text style={[ui.headline, simple && ui.simpleHeadline]}>{view.headline}</Text>
      </View>
      {!simple && <View style={ui.tasksSection}>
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
      </View>}
      {tree.can_water ? <Button title={busy ? copy.watering : copy.action} busy={busy} large={simple} leadingIcon="water"
        minimumHeight={simple ? 72 : theme.buttonLargeHeight} style={simple ? undefined : energyGradient(theme)} onPress={water} />
        // nnkienn: vườn nhỏ — Tiêu chuẩn đã có câu hướng dẫn ở trên, chỉ hiện dòng trạng thái khi đã tưới hoặc cây ra táo
        : (simple || tree.watered_today || view.fruit) && <Text style={[ui.status, tree.watered_today && ui.statusDone, simple && styles.simpleBody]}>
          {simple && view.nextTask ? view.nextTask : view.status}
        </Text>}
      {view.fruit && !simple && <Button title={copy.talkToFit} variant="secondary" onPress={openFitCoach} />}
      {/* nnkienn: hành trình 6 mốc nằm gọn trong khung nền phụ, đường tiến độ màu lá nối các mốc đã qua */}
      {!simple && <View style={ui.journeyCard}>
        <ButtonSurface style={ui.journeyToggle} accessibilityState={{ expanded: showPath }} onPress={() => setShowPath(open => !open)}>
          <Text style={ui.journeyLabel}>{copy.pathLabel}</Text>
          <View style={ui.journeyMeta}>
            <View style={ui.journeyStage}><Text style={ui.journeyStageText}>{view.stage}</Text></View>
            <Icon name="chevronDown" size={16} color={theme.muted}
              style={{ transform: [{ rotate: showPath ? "180deg" : "0deg" }] }} />
          </View>
        </ButtonSurface>
        {showPath && <View style={ui.journeyBody}>
          {path}
          <View style={ui.journeyNotes}>
            <Text style={ui.journeyHistory}>{view.history}</Text>
            <Text style={ui.journeyHow}>{copy.howTo}</Text>
          </View>
        </View>}
      </View>}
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
  scene: { padding: 16, gap: 12, alignItems: "stretch", overflow: "hidden",
    backgroundColor: theme.dawnMid, backgroundImage: `linear-gradient(180deg, ${theme.dawnTo}, ${theme.dawnMid} 62%, ${theme.dawnFrom})` },
  stageArt: { flexDirection: "row", alignItems: "flex-end", justifyContent: "center", gap: 10 },
  hill: { position: "absolute", left: "-20%", right: "-20%", bottom: -70, height: 140, borderRadius: 999, backgroundColor: theme.mascotGlow },
  title: { alignSelf: "flex-start", paddingHorizontal: 13, paddingVertical: 5, borderRadius: theme.buttonRadius, overflow: "hidden",
    backgroundColor: theme.surface, color: theme.streak, fontWeight: "700", fontSize: 14 },
  simpleChip: { fontSize: 27, color: theme.text },
  bubble: { paddingHorizontal: 16, paddingVertical: 14, borderRadius: 20,
    gap: 8, backgroundColor: theme.surface, alignSelf: "stretch" },
  bubbleHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  chapter: { color: theme.waterStrong, fontSize: 14.5, fontWeight: "700", flexShrink: 1 },
  speakerBadge: { paddingHorizontal: 9, paddingVertical: 2, borderRadius: 999, backgroundColor: theme.accent },
  speakerText: { color: theme.accentText, fontSize: 12, fontWeight: "700" },
  returningBox: { paddingHorizontal: 11, paddingVertical: 8, borderRadius: 12, backgroundColor: theme.soft },
  returningText: { color: theme.muted, fontSize: 13.5, lineHeight: 20, fontWeight: "500" },
  compactBubble: { color: theme.text, fontSize: 15, lineHeight: 23, fontWeight: "500" },
  moreToggle: { minHeight: 44, alignItems: "flex-start", justifyContent: "center", backgroundColor: "transparent" },
  body: { padding: 16, gap: 14 },
  stagePill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: theme.streakSurface },
  stage: { color: theme.streak, fontWeight: "700", fontSize: 12.5 },
  headline: { color: theme.text, fontSize: 18.5, lineHeight: 25, fontWeight: "700" },
  simpleHeadline: { fontSize: 27, lineHeight: 36 },
  tasksSection: { gap: 10, paddingTop: 12, borderTopWidth: 1, borderTopColor: theme.border },
  journeyCard: { borderRadius: 16, backgroundColor: theme.background, borderWidth: 1, borderColor: theme.border, overflow: "hidden" },
  journeyToggle: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8,
    minHeight: 46, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: "transparent",
  },
  journeyLabel: { color: theme.text, fontSize: 14.5, fontWeight: "700" },
  journeyMeta: { flexDirection: "row", alignItems: "center", gap: 6 },
  journeyStage: { paddingHorizontal: 9, paddingVertical: 2, borderRadius: 999, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border },
  journeyStageText: { color: theme.streak, fontSize: 12, fontWeight: "700" },
  journeyBody: { gap: 14, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 14, borderTopWidth: 1, borderTopColor: theme.border },
  journeyNotes: { gap: 3, paddingHorizontal: 11, paddingVertical: 9, borderRadius: 12, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border },
  journeyHistory: { color: theme.text, fontSize: 13, fontWeight: "600", lineHeight: 19 },
  journeyHow: { color: theme.muted, fontSize: 12.5, lineHeight: 18 },
  path: { flexDirection: "row" },
  // nnkienn: mốc hành trình có đủ chỗ xuống dòng trên màn cỡ chữ lớn
  pathWrap: { flexWrap: "wrap", rowGap: 12 },
  pathLine: { position: "absolute", left: "8.5%", right: "8.5%", top: 13, height: 4, borderRadius: 99, backgroundColor: theme.track, overflow: "hidden" },
  pathFill: { height: "100%", borderRadius: 99, backgroundColor: treeDone },
  step: { flex: 1, alignItems: "center", gap: 6 },
  // nnkienn: mỗi mốc chiếm một phần ba hàng khi hành trình được xếp lại
  stepWrapped: { flex: 0, width: "33.33%" },
  dot: { width: 30, height: 30, borderRadius: 15, borderWidth: 1.5, borderColor: theme.border, backgroundColor: theme.surface,
    alignItems: "center", justifyContent: "center" },
  dotPast: { borderColor: treeDone, backgroundColor: treeDone },
  dotNow: { borderWidth: 2.5, borderColor: theme.primary, backgroundColor: theme.surface },
  nowCore: { width: 9, height: 9, borderRadius: 5, backgroundColor: theme.primary },
  stepLabel: { color: theme.muted, fontSize: 11.5, lineHeight: 14.5, fontWeight: "600", textAlign: "center" },
  stepPast: { color: theme.text },
  stepNow: { color: theme.streak, fontWeight: "700" },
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
