import { router } from "expo-router";
import { View,RefreshControl,ScrollView } from "react-native";
import { Text } from "@/components/ui/typography";
import { formatPlanDate,todayAction,todayBriefText } from "@nyxara-fit/shared";
import { WeekPlan } from "@/modules/workout/components/week-plan";
import { ButtonSurface,Button,Icon,Notice,Screen } from "@/components/ui/primitives";
import { FitTabBar } from "@/components/navigation/fit-tab-bar";
import { FitTopBar } from "@/components/navigation/fit-top-bar";
import { FitMascotIdle } from "@/modules/health/components/fit-mascot-activity";
import { NutritionSummary,NutritionSkeleton } from "@/modules/journal/components/nutrition-summary";

import { WeekDots } from "@/modules/workout/components/week-progress";
import { HabitTreeCard } from "./habit-tree";

import type { useHome } from "../hooks/use-home";

// nnkienn: hiển thị tổng quan Hôm nay
export function HomeOverview({ model }: { model: ReturnType<typeof useHome> & { id: string; status: NonNullable<ReturnType<typeof useHome>["status"]>; plan: NonNullable<ReturnType<typeof useHome>["plan"]> } }) {
  const {
    overviewStyles, overview, id, t, locale, status, week, refreshOverview, refreshing, top, setView, easy, styles,
    error, theme, page, fontScale, weekOffset, reduce, waterError, waterSaving, logGlass, weekChangeError, plan,
    updateWeekPlan, mode, habit,
  } = model;
  const simple = mode === "simple";
  const ui = overviewStyles;
  const current = overview?.profile === id ? overview : undefined;
  const { workout, meals, water, brief } = current ?? {};
  const text = brief && todayBriefText(t, brief, locale);
  const weight = brief?.weight.latest;
  const preview = workout?.preview;
  const activity = workout && todayAction(t, workout.status);
  const day = workout?.day ?? meals?.day ?? water?.day;
  const number = new Intl.NumberFormat(locale);
  const goal = status.health?.sessions_per_week;
  const done = week.report?.current.totals.completed_workouts;
  const values = done !== undefined && goal !== undefined
    ? { done: number.format(done), planned: number.format(goal) } : undefined;
  const caution = status.screening?.result === "caution" && <Notice text={status.screening.advice} large={simple} />;
  const overviewErrors = current?.errors.length ? <>
    {current.errors.map(message => <Notice key={message} text={message} alert large={simple} />)}
    <Button title={t.retry} variant="secondary" onPress={refreshOverview} busy={refreshing} large={simple} />
  </> : null;

  if (simple) return <Screen>
    <View style={{ paddingTop: top }}><FitTopBar simple onSettings={() => setView("settings")} /></View>
    <View style={ui.simpleHero}>
      <FitMascotIdle size={78} />
      <Text accessibilityRole="header" style={ui.simpleTitle}>{easy.home}</Text>
      <Text style={styles.simpleBody}>{activity && workout?.status !== "ready" ? activity.hint : t.coach.simpleDashboard}</Text>
      {caution}
      {error ? <Notice text={error} alert large /> : null}
      {current?.errors.map(message => <Notice key={message} text={message} alert large />)}
      <Button large minimumHeight={72} title={activity?.destination === "workout" ? activity.label : t.workout.open}
        onPress={() => router.push("/workout")} />
      {/* nnkienn: vườn nhỏ — khi đủ việc, nút Tưới thay chỗ nút Ghi bữa để giữ tối đa hai nút */}
      {!habit.tree?.can_water && <Button large minimumHeight={64} variant="secondary" title={t.journal.logMeal} onPress={() => router.push("/journal")} />}
    </View>
    <HabitTreeCard state={habit} simple />
    <View style={ui.simpleWeek}>
      <Text style={styles.simpleBody}>{easy.weekTitle}</Text>
      {values ? <Text style={ui.simpleWeekNumber}>{easy.weekTotal.replace("{done}", values.done).replace("{planned}", values.planned)}</Text>
        : <Text style={styles.simpleBody}>{week.error ? easy.weekUnavailable : easy.loading}</Text>}
    </View>
    <Text style={styles.simpleBody}>{t.medicalNote}</Text>
  </Screen>;

  return <View style={{ flex: 1, backgroundColor: theme.background }}>
    <Screen ref={page} compact tabbed refreshControl={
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
        {text && <View style={ui.basis} accessible accessibilityLabel={`${t.dashboard.planBasis}: ${text.basis.join(", ")}`}>
          <Text style={ui.basisLabel}>{t.dashboard.planBasis}</Text>
          <View style={ui.tagRow}>{text.basis.map(item => <Text key={item} style={ui.basisChip}>{item}</Text>)}</View>
        </View>}
        <View style={[styles.panel, ui.session]}>
          {preview && <View style={ui.tagRow}>
            <Text style={ui.tag}>{t.workout.sessionPosition.replace("{number}", number.format(preview.session_number))
              .replace("{total}", number.format(preview.session_count))}</Text>
          </View>}
          <Text accessibilityRole="header" style={styles.header}>{t.workout.title}</Text>
          {preview?.exercises.length ? <ScrollView nestedScrollEnabled style={{ maxHeight: Math.max(64, 64 * fontScale) }}
            accessibilityLabel={t.workout.title}>
            {preview.exercises.map((item, index) => <View key={item.exercise_id + ":" + index} style={ui.exerciseRow}>
              <Text style={[ui.tag, ui.exerciseNumber]}>{number.format(index + 1)}</Text>
              <Text style={ui.exerciseName}>{item.name_vi}</Text>
            </View>)}
          </ScrollView> : activity && <>
            {workout.exercise && <Text style={ui.exerciseName}>{workout.exercise.name_vi}</Text>}
            <Text style={styles.body}>{activity.hint}</Text>
            {activity.destination === "week" && text?.next && <View style={[ui.tagRow, ui.next]}>
              <Icon name="calendar" size={14} color={theme.waterStrong} />
              <Text style={ui.nextText}>{text.next}</Text>
            </View>}
            {workout.status === "complete" && workout.completed_sets !== undefined && <Text style={styles.muted}>
              {t.workout.completedSets.replace("{count}", number.format(workout.completed_sets))}
            </Text>}
          </>}
          {activity ? <Button title={workout.status === "ready" ? t.workout.startTraining : activity.label} accessibilityLabel={activity.label} onPress={() => {
            if (activity.destination === "week") page.current?.scrollTo({ y: weekOffset.current, animated: !reduce });
            else router.navigate("/workout");
          }} /> : !current ? <View style={ui.skeleton} accessible accessibilityRole="progressbar" accessibilityLabel={t.loading} />
            : <Button title={t.retry} variant="secondary" busy={refreshing} onPress={refreshOverview} />}
        </View>
        {/* nnkienn: vườn nhỏ — thẻ cây ngay sau buổi tập (buổi kế tiếp luôn đứng đầu); ghi nước ngay trong thẻ */}
        <HabitTreeCard state={habit} quickWater={water && { amount: water.glass_ml, busy: waterSaving, error: waterError, onAdd: logGlass }} />
      </View>
      {error ? <Notice text={error} alert /> : null}
      {caution}
      {meals ? <NutritionSummary meals={meals} title={t.dashboard.todayNutrition} /> : !current && <NutritionSkeleton />}
      <View style={fontScale <= 1.3 ? ui.tiles : { gap: 8 }}>
        <View style={[styles.panel, ui.tile, fontScale > 1.3 && { flex: 0 }, ui.water]}>
          <Text accessibilityRole="header" style={styles.header}>{t.dashboard.water}</Text>
          {water ? <>
            <Text accessibilityLiveRegion="polite" style={ui.waterNumber}>
              {number.format(water.total_ml)} <Text style={ui.waterLabel}>{t.dashboard.milliliter}</Text>
            </Text>
            <Text style={ui.waterLabel}>{t.dashboard.waterGoal.replace("{amount}", number.format(water.goal_ml))}</Text>
            <Button variant="water" style={ui.waterButton} leadingIcon={waterError ? undefined : "plus"}
              title={waterError ? t.retry : t.dashboard.waterQuickAmount.replace("{amount}", number.format(water.glass_ml))}
              accessibilityLabel={waterError ? t.retry : t.dashboard.waterQuickAdd.replace("{amount}", number.format(water.glass_ml))}
              busy={waterSaving} onPress={logGlass} />
            <Text style={ui.waterLabel}>{water.remaining_ml === 0 ? t.dashboard.waterGoalReached
              : t.dashboard.waterRemaining.replace("{amount}", number.format(water.remaining_ml))}</Text>
          </> : !current && <View style={ui.skeleton} accessible accessibilityRole="progressbar" accessibilityLabel={t.loading} />}
          {!!waterError && <Notice text={waterError} alert />}
        </View>
        <ButtonSurface accessibilityRole="link" accessibilityLabel={t.journal.viewReport} onPress={() => setView("report")}
          style={[styles.panel, ui.tile, fontScale > 1.3 && { flex: 0 }]}>
          <Text accessibilityRole="header" style={styles.header}>{t.dashboard.weekTitle}</Text>
          {done !== undefined ? <>
            <Text style={ui.weekNumber}>{values ? t.dashboard.weekTotal.replace("{done}", values.done)
              .replace("{planned}", values.planned) : number.format(done)}</Text>
            <Text style={styles.muted}>{t.dashboard.weekCompletedLabel}</Text>
            {goal !== undefined && <WeekDots done={done} goal={goal} />}
          </> : <Text style={styles.muted}>{week.error || t.loading}</Text>}
        </ButtonSurface>
      </View>
      {overviewErrors}
      <View onLayout={event => { weekOffset.current = event.nativeEvent.layout.y; }}>
        {!!weekChangeError && <Notice text={weekChangeError} alert />}
        <WeekPlan key={plan.id} plan={plan} profileId={id} onChange={updateWeekPlan} />
      </View>
      <View style={styles.panel}>
        <Text accessibilityRole="header" style={styles.header}>{t.journal.weight}</Text>
        {weight ? <><Text style={ui.waterNumber}>{number.format(weight.weight_kg)} <Text style={styles.muted}>{t.journal.kg}</Text></Text>
          <Text style={styles.muted}>{formatPlanDate(weight.day, locale)}</Text>
          {text?.trend && <Text style={styles.muted}>{text.trend}</Text>}</>
          : brief && <Text style={styles.muted}>{t.journal.weightEmpty}</Text>}
        <Button title={t.dashboard.logWeight} variant="secondary" leadingIcon="weight"
          onPress={() => router.navigate({ pathname: "/journal", params: { entry: "weight" } })} />
      </View>
      <Text style={styles.muted}>{t.medicalNote}</Text>
    </Screen>
    <FitTabBar active="today" />
  </View>;
}
