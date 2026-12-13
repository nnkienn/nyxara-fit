import { useState } from "react";
import { router } from "expo-router";
import { View,RefreshControl,useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, TextInput } from "@/components/ui/typography";
import { apiData, formatPlanDate, simpleActivity, simpleTodayChoices, todayAction, todayBriefText, type components } from "@nyxara-fit/shared";
import { ButtonSurface,Button,Icon,Notice,Screen,useFitStyles } from "@/components/ui/primitives";
import { FitTabBar } from "@/components/navigation/fit-tab-bar";
import { FitTopBar } from "@/components/navigation/fit-top-bar";
import { nativeApi, nativeError } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { WorkoutChoice } from "@/modules/workout/components/workout-controls";
import { NutritionSummary,NutritionSkeleton } from "@/modules/journal/components/nutrition-summary";

import { FreeActivity } from "@/modules/workout/components/free-activity";
import { WeekDots } from "@/modules/workout/components/week-progress";
import { HabitTreeCard } from "./habit-tree";

import type { useHome } from "../hooks/use-home";

const previewCount = 3;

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
  const activity = workout && todayAction(t, workout.status, simple);
  const day = workout?.day ?? meals?.day ?? water?.day;
  const number = new Intl.NumberFormat(locale);
  const goal = status.health?.sessions_per_week;
  const done = week.report?.current.totals.completed_workouts;
  const values = done !== undefined && goal !== undefined
    ? { done: number.format(done), planned: number.format(goal) } : undefined;
  const caution = status.screening && status.screening.result !== "ok" && <Notice alert={status.plan_status === "stopped"} text={status.screening.advice} large={simple} />;
  const overviewErrors = current?.errors.length ? <>
    {current.errors.map(message => <Notice key={message} text={message} alert large={simple} />)}
    <Button title={t.retry} variant="secondary" onPress={refreshOverview} busy={refreshing} large={simple} />
  </> : null;

  const choices = simpleTodayChoices(t, easy.settings, !current ? t.loading : workout?.status === "no_plan" ? easy.makePlan : activity?.label);
  const [choice, setChoice] = useState<keyof typeof choices>("workout");
  const [step, setStep] = useState<"water" | "activity" | "home">("home");
  const [saved, setSaved] = useState(false);

  // nnkienn: mở đúng màn đã chọn, ghi nước và vận động không cần lịch tập
  function open() {
    setSaved(false);
    if (choice === "water" || choice === "activity") setStep(choice);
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
      {step === "activity" ? <SimpleActivity back={() => setStep("home")} saved={() => {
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
    <HabitTreeCard state={habit} active={activity?.active} caution={!!caution || workout?.status === "stopped"} simple />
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
        <View style={[styles.panel, ui.session]}>
          {preview && <View style={ui.tagRow}>
            <Text style={ui.tag}>{t.workout.sessionPosition.replace("{number}", number.format(preview.session_number))
              .replace("{total}", number.format(preview.session_count))}</Text>
          </View>}
          <Text accessibilityRole="header" style={styles.header}>{t.workout.title}</Text>
          {/* nnkienn: Hôm nay gọn — xem trước 3 bài, bỏ ScrollView lồng giữ mất thao tác cuộn trang; đủ danh sách ở Tập luyện */}
          {preview?.exercises.length ? <View accessibilityLabel={t.workout.title}>
            {preview.exercises.slice(0, previewCount).map((item, index) => <View key={item.exercise_id + ":" + index} style={ui.exerciseRow}>
              <Text style={[ui.tag, ui.exerciseNumber]}>{number.format(index + 1)}</Text>
              <Text style={ui.exerciseName}>{item.name_vi}</Text>
            </View>)}
            {preview.exercises.length > previewCount && <Text style={styles.muted}>
              {t.dashboard.moreExercises.replace("{count}", number.format(preview.exercises.length - previewCount))}</Text>}
          </View> : activity && <>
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
          {/* nnkienn: mở thẳng Cả tuần khi hành động dẫn đến lịch */}
          {activity ? <Button title={activity.label}
            onPress={() => router.navigate(activity.destination === "week" ? { pathname: "/workout", params: { view: "week" } } : "/workout")} />
            : !current ? <View style={ui.skeleton} accessible accessibilityRole="progressbar" accessibilityLabel={t.loading} />
            : <Button title={t.retry} variant="secondary" busy={refreshing} onPress={refreshOverview} />}
          <FreeActivity key={day} onChange={() => { habit.retry(); week.retry(); }} />
        </View>
        {/* nnkienn: vườn nhỏ — thẻ cây ngay sau buổi tập (buổi kế tiếp luôn đứng đầu); ghi nước ngay trong thẻ */}
        <HabitTreeCard state={habit} active={activity?.active} caution={!!caution || workout?.status === "stopped"} quickWater={water && { amount: water.glass_ml, busy: waterSaving, error: waterError, onAdd: logGlass }} />
      </View>
      {error ? <Notice text={error} alert /> : null}
      {/* nnkienn: đặt Dinh dưỡng và Tuần này cùng hàng trên cửa sổ rộng */}
      <View style={[ui.metrics, sideBySide && ui.metricsRow]}>
        {(meals || !current) && <View style={sideBySide && ui.nutritionColumn}>
          {meals ? <NutritionSummary meals={meals} title={t.dashboard.todayNutrition} /> : <NutritionSkeleton />}
        </View>}
        <ButtonSurface accessibilityRole="link" accessibilityLabel={t.journal.viewReport} onPress={() => setView("report")}
          style={[styles.panel, ui.tile, sideBySide && ui.weekColumn]}>
          <Text accessibilityRole="header" style={styles.header}>{t.dashboard.weekTitle}</Text>
          {done !== undefined ? <>
            <Text style={ui.weekNumber}>{values ? t.dashboard.weekTotal.replace("{done}", values.done)
              .replace("{planned}", values.planned) : number.format(done)} <Text style={styles.muted}>{t.dashboard.weekCompletedLabel}</Text></Text>
            {goal !== undefined && <WeekDots done={done} goal={goal} />}
          </> : <Text style={styles.muted}>{week.error || t.loading}</Text>}
        </ButtonSurface>
      </View>
      {overviewErrors}
      <Text style={styles.muted}>{t.medicalNote}</Text>
    </Screen>
    <FitTabBar active="today" />
  </View>;
}


// nnkienn: lựa chọn chữ lớn cho một lần ghi vận động, không mở danh sách xóa
function SimpleActivity({ back, saved }: { back: () => void; saved: () => void }) {
  const { t, easy } = useLanguage();
  const styles = useFitStyles();
  const copy = t.freeActivity;
  const [kind, setKind] = useState<components["schemas"]["ActivityInput"]["kind"]>("walking");
  const [level, setLevel] = useState<components["schemas"]["ActivityInput"]["intensity"]>(null);
  const [name, setName] = useState("");
  const [minutes, setMinutes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { kinds, levels, body } = simpleActivity(t, kind, minutes, level, name);

  // nnkienn: chờ xác nhận lưu rồi trở về Hôm nay
  async function save() {
    if (!body || busy) return;
    setBusy(true);
    try {
      apiData(await nativeApi.POST("/activity-logs", { body }));
      saved();
    } catch (failure) {
      setError(nativeError(failure, t));
      setBusy(false);
    }
  }

  return <>
    <Text style={styles.simpleBody}>{copy.kind}</Text>
    <View accessibilityRole="radiogroup" accessibilityLabel={copy.kind} style={{ gap: 8 }}>
      {kinds.map(key => <WorkoutChoice large key={key} label={copy.kinds[key]} checked={kind === key}
        disabled={busy} onPress={() => { setKind(key); setLevel(null); }} />)}
    </View>
    {kind === "other" && <>
      <Text style={styles.simpleBody}>{copy.name}</Text>
      <TextInput style={[styles.input, styles.simpleInput]} accessibilityLabel={copy.name} maxLength={60}
        editable={!busy} value={name} onChangeText={setName} />
    </>}
    <Text style={styles.simpleBody}>{copy.duration}</Text>
    <TextInput style={[styles.input, styles.simpleInput]} accessibilityLabel={copy.duration} keyboardType="number-pad"
      editable={!busy} value={minutes} onChangeText={setMinutes} />
    <Text style={styles.simpleBody}>{copy.intensity}</Text>
    <View accessibilityRole="radiogroup" accessibilityLabel={copy.intensity} style={{ gap: 8 }}>
      {levels.map(key => <WorkoutChoice large key={key ?? "none"} label={key ? copy.levels[key] : copy.clear}
        checked={key === level} disabled={busy} onPress={() => setLevel(key)} />)}
    </View>
    {error && <Notice text={error} alert large />}
    <Button title={copy.save} large busy={busy} disabled={!body} onPress={save} />
    <Button title={easy.back} large variant="secondary" disabled={busy} onPress={back} />
  </>;
}
