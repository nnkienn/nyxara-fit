import { useEffect, useState } from "react";
import { router } from "expo-router";
import { Animated, Easing, RefreshControl, StyleSheet, View, useWindowDimensions } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useReduceMotion } from "@/components/a11y/system";
import { Text } from "@/components/ui/typography";
import { exerciseName, formatPlanDate, restDayArt, simpleTodayChoices, todayAction, todayBriefText } from "@nyxara-fit/shared";
import { ButtonSurface,Button,Icon,Notice,Screen } from "@/components/ui/primitives";
import { FitTabBar } from "@/components/navigation/fit-tab-bar";
import { SimpleAskFit } from "@/modules/exercises/components/simple-ask-fit";
import { FitTopBar } from "@/components/navigation/fit-top-bar";
import { WorkoutChoice } from "@/modules/workout/components/workout-controls";
import { NutritionSummary,NutritionSkeleton } from "@/modules/journal/components/nutrition-summary";

import { FreeActivity } from "@/modules/workout/components/free-activity";
import { WeekDots } from "@/modules/workout/components/week-progress";
import { HabitTreeCard } from "./habit-tree";

import type { useHome } from "../hooks/use-home";

const previewCount = 3;

// nnkienn: minh họa Fit ngủ trên mây dùng native driver, tự dừng hoàn toàn khi bật giảm chuyển động
export function RestDayArt() {
  const reduceMotion = useReduceMotion();
  const [breathe] = useState(() => new Animated.Value(0));
  const [twinkle] = useState(() => new Animated.Value(0));
  const [z1] = useState(() => new Animated.Value(0));
  const [z2] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (reduceMotion) return;
    const wave = (value: Animated.Value, duration: number) => Animated.loop(Animated.sequence([
      Animated.timing(value, { toValue: 1, duration: duration / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
      Animated.timing(value, { toValue: 0, duration: duration / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
    ]));
    const drift = (value: Animated.Value, delay: number) => Animated.sequence([
      Animated.delay(delay),
      Animated.loop(Animated.timing(value, {
        toValue: 1, duration: 3200, easing: Easing.inOut(Easing.quad), useNativeDriver: true, isInteraction: false,
      })),
    ]);
    const animations = [wave(breathe, 3800), wave(twinkle, 3000), drift(z1, 0), drift(z2, 1400)];
    animations.forEach(item => item.start());
    return () => {
      animations.forEach(item => item.stop());
      breathe.setValue(0);
      twinkle.setValue(0);
      z1.setValue(0);
      z2.setValue(0);
    };
  }, [breathe, reduceMotion, twinkle, z1, z2]);

  const layer = (items: readonly (readonly [string, string])[]) => (
    <Svg width="100%" height="100%" viewBox={restDayArt.viewBox}>
      {items.map(([fill, d]) => <Path key={d} fill={fill} d={d} />)}
    </Svg>
  );

  if (reduceMotion) return layer(restDayArt.paths);

  const sleeperY = breathe.interpolate({ inputRange: [0, 1], outputRange: [0, -2.8] });
  const cloudY = breathe.interpolate({ inputRange: [0, 1], outputRange: [0, -1.2] });
  const moonRotate = breathe.interpolate({ inputRange: [0, 1], outputRange: ["-2.5deg", "2.5deg"] });
  const starsAOpacity = twinkle.interpolate({ inputRange: [0, 1], outputRange: [1, 0.42] });
  const starsBOpacity = twinkle.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] });
  const zStyle = (value: Animated.Value) => ({
    opacity: value.interpolate({ inputRange: [0, 0.25, 0.75, 1], outputRange: [0, 1, 0.85, 0] }),
    transform: [
      { translateX: value.interpolate({ inputRange: [0, 1], outputRange: [0, 5] }) },
      { translateY: value.interpolate({ inputRange: [0, 1], outputRange: [3, -7] }) },
      { scale: value.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.05] }) },
    ],
  });

  return <View style={{ width: "100%", height: "100%" }}>
    <View style={StyleSheet.absoluteFill}>{layer(restDayArt.layers.backdrop)}</View>
    <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate: moonRotate }] }]}>
      {layer(restDayArt.layers.moon)}
    </Animated.View>
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: starsAOpacity }]}>
      {layer(restDayArt.layers.starsGold)}
    </Animated.View>
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: starsBOpacity }]}>
      {layer(restDayArt.layers.starsWhite)}
    </Animated.View>
    <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateY: sleeperY }] }]}>
      {layer(restDayArt.layers.sleeper)}
    </Animated.View>
    <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateY: cloudY }] }]}>
      {layer(restDayArt.layers.cloud)}
    </Animated.View>
    <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateY: sleeperY }] }]}>
      {layer(restDayArt.layers.hands)}
    </Animated.View>
    <Animated.View style={[StyleSheet.absoluteFill, zStyle(z1)]}>
      {layer(restDayArt.layers.zzzLower)}
    </Animated.View>
    <Animated.View style={[StyleSheet.absoluteFill, zStyle(z2)]}>
      {layer(restDayArt.layers.zzzUpper)}
    </Animated.View>
  </View>;
}

// nnkienn: hiển thị tổng quan Hôm nay
export function HomeOverview({ model }: { model: ReturnType<typeof useHome> & { id: string; status: NonNullable<ReturnType<typeof useHome>["status"]> } }) {
  const {
    overviewStyles, overview, id, t, locale, status, week, refreshOverview, refreshing, top, setView, easy, styles,
    error, theme, waterError, waterSaving, logGlass, mode, habit,
  } = model;
  const simple = mode === "simple";
  const { width, fontScale } = useWindowDimensions();
  const { left, right } = useSafeAreaInsets();
  const sideBySide = width - left - right >= 700 && fontScale <= 1.3;
  const ui = overviewStyles;
  const current = overview?.profile === id ? overview : undefined;
  const { workout, meals, water, brief } = current ?? {};
  const text = brief && todayBriefText(t, brief, locale);
  const preview = workout?.preview;
  const activity = workout && todayAction(t, workout, simple);
  const restDay = workout?.status === "rest_day";
  const day = workout?.day ?? meals?.day ?? water?.day;
  const number = new Intl.NumberFormat(locale);
  const goal = week.report?.planned_workouts || undefined;
  const done = week.report?.current.totals.completed_workouts;
  const values = done !== undefined && goal !== undefined
    ? { done: number.format(done), planned: number.format(goal) } : undefined;
  const quiet = Boolean(status.caution_advice || habit.tree?.is_quiet);
  const caution = status.caution_advice ? <Notice alert={status.workout_gate === "stopped"} text={status.caution_advice} large={simple} /> : null;
  const overviewErrors = current?.errors.length ? <>
    {current.errors.map(message => <Notice key={message} text={message} alert large={simple} />)}
    <Button title={t.retry} variant="secondary" onPress={refreshOverview} busy={refreshing} large={simple} />
  </> : null;

  const baseChoices = simpleTodayChoices(t, easy.settings, !current ? t.loading : workout?.status === "no_plan" ? easy.makePlan : activity?.label);
  const choices = { ...baseChoices, askFit: easy.askFit.title };
  const [choice, setChoice] = useState<keyof typeof choices>("workout");
  const [step, setStep] = useState<"water" | "activity" | "askFit" | "home">("home");
  const [saved, setSaved] = useState(false);

  // nnkienn: mở đúng màn đã chọn, gồm lối Hỏi Fit cho chế độ Đơn giản
  function open() {
    setSaved(false);
    if (choice === "water" || choice === "activity" || choice === "askFit") setStep(choice);
    else if (choice === "settings") setView("settings");
    else if (choice === "meal") router.push("/journal");
    else if (!activity) void refreshOverview();
    else if (activity.destination === "week") setView("report");
    else router.push("/workout");
  }

  if (simple && step !== "home") return <Screen key={step}>
    <View style={[styles.panel, { marginTop: top }]}>
      <Text accessibilityRole="header" style={ui.simpleTitle}>{choices[step]}</Text>
      {caution}
      {step === "askFit" ? <SimpleAskFit onBack={() => setStep("home")}
        onCaptureMeal={() => router.push({ pathname: "/journal", params: { capture: "meal" } })} />
      : step === "activity" ? <FreeActivity simple back={() => setStep("home")} onChange={() => {
        habit.retry(); week.retry(); setSaved(true); setStep("home");
      }} /> : <>
        {waterError && <Notice text={waterError} alert large />}
        {water ? <>
          <Text style={styles.simpleBody}>{t.dashboard.waterLogged} · {number.format(water.total_ml)} {t.dashboard.milliliter}</Text>
          <Button large busy={waterSaving} title={t.dashboard.waterQuickAdd.replace("{amount}", number.format(water.glass_ml))} onPress={logGlass} />
        </> : <>
          {current?.errors.map(message => <Notice key={message} text={message} alert large />)}
          <Button large title={t.retry} busy={refreshing} onPress={refreshOverview} />
        </>}
        <Button large title={easy.back} variant="secondary" disabled={waterSaving} onPress={() => setStep("home")} />
      </>}
    </View>
  </Screen>;

  if (simple) return <Screen key="home">
    <View style={[ui.simpleHero, { marginTop: top }]}>
      <Text accessibilityRole="header" style={ui.simpleTitle}>{easy.home}</Text>
      {caution}
      {saved && <Notice text={t.freeActivity.saved} large />}
      {error ? <Notice text={error} alert large /> : null}
      {current?.errors.map(message => <Notice key={message} text={message} alert large />)}
      {activity && <Text style={styles.simpleBody}>{activity.hint}</Text>}
      <View accessibilityRole="radiogroup" accessibilityLabel={easy.home} style={{ gap: 8 }}>
        {(Object.keys(choices) as (keyof typeof choices)[]).map(key =>
          <WorkoutChoice key={key} label={choices[key]} large
            checked={choice === key} disabled={false} onPress={() => setChoice(key)} />)}
      </View>
      <Button large minimumHeight={72} title={choices[choice]}
        disabled={choice === "workout" && !current} onPress={open} />
    </View>
    <HabitTreeCard state={habit} active={activity?.active} caution={quiet} simple />
    <View style={ui.simpleWeek}>
      <Text style={styles.simpleBody}>{easy.weekTitle}</Text>
      {values ? <Text style={ui.simpleWeekNumber}>{easy.weekTotal.replace("{done}", values.done).replace("{planned}", values.planned)}</Text>
        : <Text style={styles.simpleBody}>{week.error ? easy.weekUnavailable : easy.loading}</Text>}
    </View>
    <Text style={styles.simpleBody}>{t.medicalNote}</Text>
  </Screen>;

  return <View style={{ flex: 1, backgroundColor: theme.background }}>
    <Screen compact tabbed refreshControl={
      <RefreshControl refreshing={refreshing} onRefresh={refreshOverview} tintColor={theme.primary} colors={[theme.primary]} />
    }>
      <View style={[ui.band, { paddingTop: top + 4 }]}>
        <FitTopBar onSettings={() => setView("settings")} />
        <View style={ui.greeting}>
          <View style={ui.greetingText}>
            {day && <Text style={styles.muted}>{formatPlanDate(day, locale)}</Text>}
            <Text accessibilityRole="header" style={styles.title}>{text?.greeting ?? t.dashboard.today}</Text>
            {text?.streak && <Text style={[ui.tag, ui.streak]}>{text.streak}</Text>}
          </View>
        </View>
        {caution}
        <HabitTreeCard state={habit} active={activity?.active} caution={quiet} quickWater={water && { amount: water.glass_ml, busy: waterSaving, error: waterError, onAdd: logGlass }} />
        <View style={[styles.panel, ui.session, restDay && ui.restDay]}>
          {preview && <View style={ui.tagRow}>
            <Text style={ui.tag}>{t.workout.sessionPosition.replace("{number}", number.format(preview.session_number))
              .replace("{total}", number.format(preview.session_count))}</Text>
          </View>}
          <View style={ui.sessionHeading}>
            <View style={ui.sessionText}>
              <Text accessibilityRole="header" style={styles.header}>{t.workout.title}</Text>
              {restDay && <Text style={styles.muted}>{activity?.hint}</Text>}
            </View>
            {restDay && fontScale <= 1.3 && <View style={ui.restArt} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <RestDayArt />
            </View>}
          </View>
          {/* nnkienn: Hôm nay gọn — xem trước 3 bài, bỏ ScrollView lồng giữ mất thao tác cuộn trang; đủ danh sách ở Tập luyện */}
          {preview?.exercises.length ? <View accessibilityLabel={t.workout.title}>
            {preview.exercises.slice(0, previewCount).map((item, index) => <View key={item.exercise_id + ":" + index} style={ui.exerciseRow}>
              <Text style={[ui.tag, ui.exerciseNumber]}>{number.format(index + 1)}</Text>
              <Text style={ui.exerciseName}>{exerciseName(locale, item)}</Text>
            </View>)}
            {preview.exercises.length > previewCount && <Text style={styles.muted}>
              {t.dashboard.moreExercises.replace("{count}", number.format(preview.exercises.length - previewCount))}</Text>}
          </View> : !restDay && activity && <>
            {workout.exercise && <Text style={ui.exerciseName}>{exerciseName(locale, workout.exercise)}</Text>}
            <Text style={styles.body}>{activity.hint}</Text>
            {workout.status === "complete" && workout.completed_sets !== undefined && <Text style={styles.muted}>
              {t.workout.completedSets.replace("{count}", number.format(workout.completed_sets))}
            </Text>}
          </>}
          {/* nnkienn: mở thẳng Cả tuần khi hành động dẫn đến lịch */}
          {activity?.destination === "week" ?
            <ButtonSurface style={ui.weekLink} accessibilityRole="link"
              onPress={() => router.navigate({ pathname: "/workout", params: { view: "week" } })}>
              {fontScale <= 1.3 && <View style={ui.calendar}><Icon name="calendar" size={24} color={theme.waterStrong} /></View>}
              <View style={ui.weekContent}>
                {text?.next && <View style={ui.next}>
                  <Text style={styles.muted}>{t.workout.nextWorkout}</Text>
                  <Text style={[styles.header, ui.nextDate]}>{text.next}</Text>
                </View>}
                <View style={ui.weekAction}>
                  <Text style={ui.weekLabel}>{activity.label}</Text>
                  <Icon name="forward" size={18} color={theme.primaryStrong} />
                </View>
              </View>
            </ButtonSurface>
            : activity ? <Button title={activity.label} onPress={() => router.navigate("/workout")} />
            : !current ? <View style={ui.skeleton} accessible accessibilityRole="progressbar" accessibilityLabel={t.loading} />
            : <Button title={t.retry} variant="secondary" busy={refreshing} onPress={refreshOverview} />}
          <FreeActivity key={day} onChange={() => { habit.retry(); week.retry(); }} />
        </View>
      </View>
      {error ? <Notice text={error} alert /> : null}
      {/* nnkienn: đặt Dinh dưỡng và Tuần này cùng hàng trên cửa sổ rộng */}
      <View style={[ui.metrics, sideBySide && ui.metricsRow]}>
        {(meals || !current) && <View style={sideBySide && ui.nutritionColumn}>
          {meals ? <NutritionSummary meals={meals} title={t.dashboard.todayNutrition} /> : <NutritionSkeleton />}
        </View>}
        <ButtonSurface accessibilityRole="link" accessibilityLabel={t.journal.viewReport} onPress={() => setView("report")}
          style={[styles.panel, ui.tile, sideBySide && ui.weekColumn]}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Text accessibilityRole="header" style={[styles.header, { flex: 1 }]}>{t.dashboard.weekTitle}</Text>
            <Icon name="forward" size={18} color={theme.primaryStrong} />
          </View>
          {done !== undefined ? <>
            <Text style={ui.weekNumber}>{values ? t.dashboard.weekTotal.replace("{done}", values.done)
              .replace("{planned}", values.planned) : number.format(done)} <Text style={styles.muted}>{t.dashboard.weekCompletedLabel}</Text></Text>
            {goal !== undefined && <WeekDots done={done} goal={goal} />}
            <Text style={styles.muted}>{t.journal.loggedMeals.replace("{count}", number.format(week.report?.current.totals.nutrition?.confirmed_meals ?? 0))}</Text>
          </> : <Text style={styles.muted}>{week.error || t.loading}</Text>}
        </ButtonSurface>
      </View>
      {week.report?.weekly_recap_day && <Button variant="secondary"
        title={t.settings.reminders.weeklyRecap} onPress={() => setView("recap")} />}
      {overviewErrors}
      <Text style={styles.muted}>{t.medicalNote}</Text>
    </Screen>
    <FitTabBar active="today" />
  </View>;
}
