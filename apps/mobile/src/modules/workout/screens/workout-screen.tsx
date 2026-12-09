import { router, useFocusEffect, useNavigation } from "expo-router";
import { impactAsync, ImpactFeedbackStyle } from "expo-haptics";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Animated, BackHandler, Easing, Image, Linking, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fitDisplayFont, Text } from "@/components/ui/typography";
import { apiData, FitApiError, formatPlanDate, formatRestTime, previewWorkoutSwap, type components, type FitTheme } from "@nyxara-fit/shared";
import { useFitAppearance, useThemeStyle } from "@/components/ui/appearance";
import { apiUrl, nativeApi, nativeError } from "@/client/api";
import { FitTabBar } from "@/components/navigation/fit-tab-bar";
import { FitTopBar } from "@/components/navigation/fit-top-bar";
import { LanguageSwitch, useLanguage } from "@/components/localization/language";
import { ButtonSurface, Button, dawnGradient, Icon, Notice, Screen, useFitStyles } from "@/components/ui/primitives";
import { useReduceMotion } from "@/components/a11y/system";
import { ChangeOptions } from "../components/change-options";
import { WeekPlan } from "../components/week-plan";
import { useWorkoutWeek, WeekDots, WeekReport } from "../components/week-progress";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { FitMascotIdle } from "@/modules/health/components/fit-mascot-activity";

const gymPhoto = require("../../../../../web/public/images/nyxara-fit-gym-workout.webp");
const homePhoto = require("../../../../../web/public/images/dashboard-training.webp");
const workoutPhotos = { gym: gymPhoto, home: homePhoto, park: homePhoto, other: homePhoto } as const;

type Workout = components["schemas"]["TodayWorkout"];
type Action = components["schemas"]["WorkoutStepInput"]["action"];
type Effort = NonNullable<components["schemas"]["FinishWorkoutInput"]["effort"]>;
type Pain = components["schemas"]["WorkoutPainInput"]["pain"];
type Command = { action: Action } | { action: "finish"; effort?: Effort } | { action: "report_pain"; pain: Pain }
  | Pick<components["schemas"]["WorkoutSwapInput"], "action" | "exercise_id">;
type WorkoutVersion = Pick<Workout, "plan_id" | "day" | "revision">;
const efforts = [1, 2, 3] as const;

// nnkienn: ứng dụng khôi phục đúng buổi, hiệp và thời điểm nghỉ đã lưu
export function WorkoutScreen() {
  const styles = useFitStyles();
  const ui = useThemeStyle(createUi);
  const { theme } = useFitAppearance();
  const { t, locale } = useLanguage();
  const { top, bottom, left, right } = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const navigation = useNavigation();
  const copy = t.workout;
  const [workout, setWorkout] = useState<Workout>();
  const [profileId, setProfileId] = useState<string>();
  const [week, setWeek] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [weeklyGoal, setWeeklyGoal] = useState<number | null>();
  const [plan, setPlan] = useState<components["schemas"]["Plan"] | null>();
  const [weekError, setWeekError] = useState("");
  const [weekChangeError, setWeekChangeError] = useState("");
  const [simple, setSimple] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [painStep, setPainStep] = useState<"screen" | "location">();
  const [chooseAfterRest, setChooseAfterRest] = useState(false);
  const [afterRestAction, setAfterRestAction] = useState<"resume" | "next">();
  const [pain, setPain] = useState<Pain>();
  const [effort, setEffort] = useState<Effort>();
  const [urgent, setUrgent] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [steps, setSteps] = useState<string[]>();
  const [alternatives, setAlternatives] = useState<components["schemas"]["ExerciseAlternatives"]>();
  const [askConfirmation, dialog] = useConfirmDialog();
  const sending = useRef(false);
  const complete = workout?.status === "complete";
  const progress = useWorkoutWeek(complete && !simple ? profileId : undefined, workout?.revision);

  useEffect(() => {
    if (!complete || simple || !profileId) return;
    const controller = new AbortController();
    const { signal } = controller;
    setWeeklyGoal(undefined);
    void nativeApi.GET("/profiles/{profile_id}/health", { params: { path: { profile_id: profileId } }, signal })
      .then(apiData).then(result => { if (!signal.aborted) setWeeklyGoal(result.health?.sessions_per_week ?? null); })
      .catch(() => { if (!signal.aborted) setWeeklyGoal(null); });
    return () => controller.abort();
  }, [complete, profileId, simple]);

  // nnkienn: lấy lại tiến độ khi chuyển ứng dụng hoặc quay về từ màn hướng dẫn
  const load = useCallback(async () => {
    setError("");
    try {
      const [profile, today] = await Promise.all([
        nativeApi.GET("/profiles/me"), nativeApi.GET("/workouts/today", { params: { query: { preview: true } } }),
      ]);
      const me = apiData(profile);
      setProfileId(me.id);
      setSimple(me.ui_mode === "simple");
      setWorkout(apiData(today));
      setAlternatives(undefined);
      setChooseAfterRest(false);
    } catch (failure) {
      if (failure instanceof FitApiError && failure.status === 401) router.replace("/");
      setError(nativeError(failure, t));
    }
  }, [t]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  // nnkienn: tải lộ trình khi mở Cả tuần, dùng phản hồi mới nhất khi chỉnh lịch
  async function loadWeek() {
    if (!profileId) return;
    setWeekError("");
    setWeekChangeError("");
    try {
      setPlan(apiData(await nativeApi.GET("/plans/{profile_id}", { params: { path: { profile_id: profileId } } })));
    } catch (failure) {
      setWeekError(nativeError(failure, { error: t.setup.loadError, sessionExpired: t.sessionExpired }));
    }
  }

  const resting = workout?.status === "rest" && !painStep && !urgent;
  useFocusEffect(useCallback(() => {
    if (!resting || !chooseAfterRest) return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!sending.current) setChooseAfterRest(false);
      return true;
    });
    return () => back.remove();
  }, [chooseAfterRest, resting]));
  useEffect(() => {
    if (!resting) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [resting]);

  const activeExercise = workout?.exercise?.exercise_id;
  useEffect(() => {
    setSteps(undefined);
    if (!simple || !activeExercise) return;
    let active = true;
    void nativeApi.GET("/exercises/{exercise_id}", { params: { path: { exercise_id: activeExercise } } })
      .then(apiData).then((guide) => { if (active) setSteps(guide.steps); })
      .catch((failure: unknown) => { if (active) setError(nativeError(failure, t)); });
    return () => { active = false; };
  }, [activeExercise, simple, t]);

  // nnkienn: xem bài do backend lọc cho tiến độ hiện hành của buổi tập
  async function openSwap() {
    if (!workout || sending.current) return;
    sending.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setAlternatives(await previewWorkoutSwap(nativeApi, workout));
    } catch (failure) {
      if (failure instanceof FitApiError && failure.status === 409) {
        await load();
        setNotice(nativeError(failure, { error: copy.changed, sessionExpired: t.sessionExpired }));
      } else {
        setError(nativeError(failure, t));
      }
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  // nnkienn: lưu một thao tác và đọc lại khi buổi đã đổi trên thiết bị khác
  async function send(command: Command, version: WorkoutVersion | undefined = workout) {
    if (!version?.plan_id || sending.current) return;
    sending.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const next = apiData(await nativeApi.POST("/workouts/today/actions", {
        body: { ...command, plan_id: version.plan_id, day: version.day, revision: version.revision ?? 0 },
      }));
      setWorkout(next);
      setAlternatives(undefined);
      setChooseAfterRest(false);
      setPainStep(undefined);
      setPain(undefined);
      if (next.swapped) setNotice(copy.swapped);
      if (next.skipped) setNotice(copy.skipped);
    } catch (failure) {
      if (failure instanceof FitApiError && failure.status === 409) {
        setAlternatives(undefined);
        setPainStep(undefined);
        setPain(undefined);
        await load();
        setNotice(copy.changed);
      } else {
        setError(failure instanceof FitApiError ? nativeError(failure, t) : copy.retrySave);
      }
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  const body = simple ? styles.simpleBody : styles.body;
  const status = workout?.status;
  const current = workout?.exercise;
  const number = new Intl.NumberFormat(locale);
  const dose = (rx: components["schemas"]["Prescription"]) => copy.prescription
    .replace("{sets}", number.format(rx.sets))
    .replace("{reps}", rx.rep_min === rx.rep_max ? number.format(rx.rep_min) : `${number.format(rx.rep_min)}–${number.format(rx.rep_max)}`);
  const back = <Button title={simple ? t.back : copy.back} large={simple} variant="secondary" onPress={() => router.dismissTo("/")} />;
  const title = urgent || status === "stopped" ? copy.stopped
    : painStep === "screen" ? copy.safetyQuestion : painStep === "location" ? copy.painPrompt
    : alternatives ? t.planEdit.replace
    : status === "rest" ? (chooseAfterRest ? copy.restChoice : copy.rest)
    : status === "exercise" && current ? current.name_vi
    : status === "effort" ? copy.effortTitle : status === "complete" ? copy.done : copy.title;
  const progressText = `${copy.exercise} ${number.format(workout?.exercise_number ?? 0)} ${copy.of} ${number.format(workout?.exercise_count ?? 0)}`;
  const simpleProgress = <Text style={body}>{progressText}</Text>;
  const setsDone = current?.sets_completed ?? 0;
  const sets = <Text style={body}>{copy.roundCount} <Text style={{ fontVariant: ["tabular-nums"] }}>{number.format(setsDone)}</Text></Text>;
  const nextLabel = workout?.exercise_number === workout?.exercise_count ? copy.endExercises : copy.next;
  const setTracker = current && <SetTracker label={copy.setCount} done={setsDone} planned={current.prescription?.sets} format={number.format} />;
  // nnkienn: hỏi lại trước khi đổi bài hoặc kết thúc sớm trong chế độ Đơn giản
  async function goNext() {
    if (simple) {
      const result = await askConfirmation({
        title: nextLabel === copy.endExercises ? copy.confirmFinish : t.planEdit.replace,
        detail: nextLabel, cancelLabel: t.security.cancel, actionLabel: nextLabel, large: true,
      });
      if (result !== "confirmed") return;
    }
    await send({ action: "next" });
  }

  // nnkienn: mở cùng bước sàng lọc đau khi đang tập hoặc đang nghỉ
  const reportPain = () => setPainStep("screen");
  const painAction = <Button title={copy.pain} large={simple} variant="destructive" disabled={busy} onPress={reportPain} />;
  // nnkienn: phản hồi chạm cho thao tác ghi hiệp và tiếp tục tập
  const mainAction = (label: string, command: Command) => <Button title={label} busy={busy}
    onPress={() => { void impactAsync(ImpactFeedbackStyle.Medium).catch(() => undefined); void send(command); }}
    minimumHeight={56} />;
  let actions: ReactNode;
  let pinnedActions: ReactNode;

  if (urgent || status === "stopped") {
    const emergency = urgent || workout?.stopped === "urgent";
    const retry = urgent && (status === "exercise" || status === "rest") && (error || notice === copy.changed);
    actions = <>
      <Notice text={emergency ? copy.urgentAdvice : workout?.stopped === "screening" ? copy.screeningAdvice : copy.painAdvice}
        alert large={simple} />
      {emergency && <Button title={copy.call} large={simple} onPress={() => {
        void Linking.openURL("tel:115").catch(() => setError(copy.urgentAdvice));
      }} />}
      {retry ? <Button title={t.retry} large={simple} variant="secondary" disabled={busy}
        onPress={() => send({ action: "report_pain", pain: "urgent" })} /> : back}
    </>;
  } else if (painStep === "screen") {
    actions = <>
      <Button title={copy.urgentYes} large={simple} disabled={busy} onPress={() => {
        setUrgent(true);
        void send({ action: "report_pain", pain: "urgent" });
      }} />
      <Button title={copy.urgentNo} large={simple} variant="secondary" disabled={busy} onPress={() => setPainStep("location")} />
    </>;
  } else if (painStep === "location") {
    const choices = { ...t.profileForm.joints, ongoing: copy.painOngoing };
    actions = <>
      <Text style={body}>{copy.painLight}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={copy.painPrompt} style={styles.row}>
        {(Object.keys(choices) as Exclude<Pain, "urgent">[]).map((option) => <WorkoutChoice
          key={option} label={choices[option]} checked={pain === option} large={simple === true}
          disabled={busy} onPress={() => setPain(option)} />)}
      </View>
      <Button title={copy.confirmPain} large={simple} disabled={busy} onPress={() => {
        if (pain) void send({ action: "report_pain", pain });
        else setError(copy.choosePain);
      }} />
      <Button title={t.back} large={simple} variant="secondary" disabled={busy} onPress={() => {
        setPainStep(undefined); setPain(undefined); setError("");
      }} />
    </>;
  } else if (alternatives) {
    actions = <>
      {resting && workout?.rest_started_at &&
        <Text style={[styles.title, { fontVariant: ["tabular-nums"] }]}>
          {formatRestTime(workout.rest_started_at, now)}
        </Text>}
      <ChangeOptions label={t.planEdit.chooseExercise} empty={t.planEdit.noExercises} busy={busy}
        options={alternatives.alternatives.map(item => ({ value: item.exercise_id, label: item.name_vi }))}
        onConfirm={exercise_id => send({ action: "swap_exercise", exercise_id }, alternatives)}
        onCancel={() => { setAlternatives(undefined); setError(""); }} />
    </>;
  } else if (status === "exercise" && current) {
    actions = simple ? <>
      {simpleProgress}
      <Text style={body}>{current.explanation}</Text>
      {steps?.map((step, index) => <Text style={body} key={index}>{index + 1}. {step}</Text>)}
      {sets}
    </> : <>
      {current.prescription && <Text style={ui.target}>{dose(current.prescription)}</Text>}
      {setTracker}
      <Text style={ui.tip}>{current.explanation}</Text>
      <View style={ui.actionRow}>
        <Button style={ui.actionColumn} title={t.planEdit.replace} variant="secondary" disabled={busy} onPress={openSwap} />
        <Button style={ui.actionColumn} title={nextLabel} variant="secondary" disabled={busy} onPress={goNext} />
      </View>
      <ButtonSurface accessibilityRole="link" style={ui.guide} onPress={() => router.push({
        pathname: "/exercise/[exerciseId]", params: { exerciseId: current.exercise_id },
      })}><Text style={styles.link}>{t.exercise}</Text></ButtonSurface>
    </>;
    pinnedActions = <>
      {simple ? <Button title={copy.recordRound} large busy={busy} onPress={() => send({ action: "record_set" })} />
        : mainAction(copy.recordSet, { action: "record_set" })}
      {painAction}
    </>;
  } else if (resting && current && workout?.rest_started_at) {
    const clock = formatRestTime(workout.rest_started_at, now);
    if (simple && chooseAfterRest) {
      actions = <>
        <View accessibilityRole="radiogroup" accessibilityLabel={copy.restChoice} style={styles.row}>
          <WorkoutChoice label={copy.resume} checked={afterRestAction === "resume"} large disabled={busy}
            onPress={() => setAfterRestAction("resume")} />
          <WorkoutChoice label={nextLabel} checked={afterRestAction === "next"} large disabled={busy}
            onPress={() => setAfterRestAction("next")} />
        </View>
        <Button title={t.coach.continue} large busy={busy} disabled={!afterRestAction}
          onPress={() => afterRestAction === "resume" ? send({ action: "resume" }) : goNext()} />
      </>;
    } else {
      actions = simple ? <>
        {simpleProgress}
        <Text style={body}>{current.name_vi}</Text>
        <RestClock time={clock} simple />
        {sets}
      </> : <>
        <RestClock time={clock} />
        <Text accessibilityRole="header" style={[ui.sessionTitle, ui.center]}>{current.name_vi}</Text>
        <Text style={ui.restTag}>{copy.completedSets.replace("{count}", number.format(setsDone))}</Text>
        <Button title={t.planEdit.replace} variant="secondary" disabled={busy} onPress={openSwap} />
      </>;
      pinnedActions = simple ? <>
        <Button title={t.dashboard.continueWorkout} large disabled={busy} onPress={() => {
          setAfterRestAction(undefined);
          setChooseAfterRest(true);
        }} />
        {painAction}
      </> : <>
        {mainAction(copy.resume, { action: "resume" })}
        <View style={ui.actionRow}>
          <Button style={ui.actionColumn} title={nextLabel} variant="secondary" disabled={busy} onPress={goNext} />
          <View style={ui.actionColumn}>{painAction}</View>
        </View>
      </>;
    }
  } else if (status === "effort") {
    const save = () => {
      if (!effort && workout?.completed_sets) { setError(copy.chooseEffort); return; }
      void send({ action: "finish", effort });
    };
    actions = <>
      {workout?.completed_sets ? <View accessibilityRole="radiogroup" accessibilityLabel={copy.effortTitle} style={simple ? styles.row : ui.efforts}>
        {efforts.map((level) => simple
          ? <WorkoutChoice key={level} label={copy.effortLabels[level - 1]} checked={effort === level} large disabled={busy} onPress={() => setEffort(level)} />
          : <EffortTile key={level} level={level} label={copy.effortLabels[level - 1]} checked={effort === level} disabled={busy} onPress={() => setEffort(level)} />)}
      </View> : <Text style={body}>{copy.noSets}</Text>}
      <Button title={copy.save} large={simple} busy={busy} onPress={save} />
    </>;
  } else if (status === "complete") {
    actions = simple ? <>
      <DoneBadge total={number.format(workout?.completed_sets ?? 0)} label={copy.totalRounds} simple />{back}
    </> : <>
      <DoneBadge total={number.format(workout?.completed_sets ?? 0)} label={copy.totalSets} />
      {progress.report && <View style={ui.completionWeek}>
        <Text style={styles.header}>{t.dashboard.weekTitle}</Text>
        <Text style={styles.body}>{weeklyGoal != null ? t.dashboard.weekProgress
          .replace("{done}", number.format(progress.report.current.totals.completed_workouts))
          .replace("{planned}", number.format(weeklyGoal)) : t.journal.workouts + ": " + number.format(progress.report.current.totals.completed_workouts)}</Text>
        {weeklyGoal != null && <WeekDots done={progress.report.current.totals.completed_workouts} goal={weeklyGoal} />}
      </View>}
      {progress.error && <Notice text={progress.error} alert />}
      <Button title={copy.backToday} onPress={() => router.dismissTo("/")} />
      <Button title={copy.weekReport} variant="secondary" onPress={() => setReportOpen(true)} />
    </>;
  } else if (status === "ready") {
    actions = <>
      <Button title={copy.start} large={simple} disabled={busy} onPress={() => send({ action: "start" })} />
      {back}
    </>;
  } else if (status) {
    actions = <><Text style={body}>{status === "rest_day" ? copy.restDay : status === "no_exercises" ? copy.noExercises : copy.noPlan}</Text>{back}</>;
  } else {
    actions = error ? <Button title={t.retry} onPress={load} variant="secondary" /> : <Notice text={t.loading} />;
  }

  const preview = workout?.preview;
  const custom = simple === false && !!workout;
  const overview = custom && !urgent && !painStep && !alternatives
    && (status === "ready" || status === "rest_day" || status === "no_exercises" || status === "no_plan");
  const moving = !urgent && !painStep && !alternatives && (status === "exercise" || status === "rest");
  const hideHeader = custom || (simple && ((status === "rest" && !chooseAfterRest) || !!painStep));
  const restScreen = moving && resting && !chooseAfterRest;
  useLayoutEffect(() => {
    navigation.setOptions({
      headerShown: !hideHeader,
      headerRight: simple ? () => null : LanguageSwitch,
      headerLeft: simple && chooseAfterRest ? () => <ButtonSurface accessibilityLabel={t.back} style={ui.guide}
        onPress={() => setChooseAfterRest(false)}>
        <Text style={styles.simpleBody}>{t.back}</Text>
      </ButtonSurface> : undefined,
    });
  }, [navigation, hideHeader, simple, chooseAfterRest, styles.simpleBody, t.back, ui.guide]);

  // nnkienn: báo lỗi ở mục Cả tuần khi dữ liệu lộ trình đổi
  function updateWeekPlan(next: typeof plan, conflict = "") {
    setPlan(next);
    setWeekChangeError(conflict);
    void load();
  }

  const dock = pinnedActions && <View style={[ui.dock, {
    paddingLeft: 16 + left, paddingRight: 16 + right, paddingBottom: simple || restScreen ? bottom + 12 : 4,
  }]}>
    {pinnedActions}
  </View>;

  if (reportOpen && complete && !simple) return <View style={[styles.background, { flex: 1, paddingTop: top }]}>
    <Screen tabbed>
      <Text accessibilityRole="header" style={styles.title}>{t.journal.reports}</Text>
      <Button title={t.back} variant="secondary" onPress={() => setReportOpen(false)} />
      <WeekReport week={progress} />
      {!week && <Button title={copy.wholeWeek} variant="secondary" onPress={() => { setWeek(true); void loadWeek(); }} />}
      {week && (weekError ? <><Notice text={weekError} alert /><Button title={t.retry} variant="secondary" onPress={loadWeek} /></>
        : plan && profileId ? <WeekPlan plan={plan} profileId={profileId} onChange={updateWeekPlan} />
        : <Notice text={plan === null ? t.plan.empty : t.loading} />)}
      {week && weekChangeError && <Notice text={weekChangeError} alert />}
    </Screen>
    <FitTabBar active="workout" />
  </View>;

  if (overview && workout) {
    return <View style={{ flex: 1, backgroundColor: theme.background }}>
      <Screen tabbed>
        <View style={{ paddingTop: top }}><FitTopBar /></View>
        <View style={ui.hero}>
          {!week && preview && <Image source={workoutPhotos[preview.setting]} resizeMode="cover" style={ui.heroImage} accessible={false} />}
          <View style={ui.heroCopy}>
            <Text style={styles.muted}>{formatPlanDate(workout.day, locale)}</Text>
            <Text accessibilityRole="header" style={styles.title}>{week ? copy.wholeWeek : title}</Text>
            {!week && preview && <View style={ui.tags}>
              <Text style={ui.tag}>{copy.sessionPosition.replace("{number}", number.format(preview.session_number))
                .replace("{total}", number.format(preview.session_count))}</Text>
              <Text style={[ui.tag, ui.skyTag]}>{t.profileForm.settings[preview.setting]}</Text>
            </View>}
          </View>
        </View>
        <View style={ui.body}>
          <View style={ui.segment} accessibilityRole="tablist">
            {([[false, t.dashboard.today], [true, copy.wholeWeek]] as const).map(([value, label]) => <ButtonSurface key={label}
              accessibilityRole="tab" accessibilityState={{ selected: week === value }}
              onPress={() => { setWeek(value); if (value && !week) void loadWeek(); }}
              style={[ui.segmentItem, week === value && styles.controlSelected]} pressedStyle={styles.controlSelected}>
              <Text style={[ui.segmentText, week === value && ui.segmentTextActive]}>{label}</Text>
            </ButtonSurface>)}
          </View>
          {error ? <Notice text={error} alert /> : null}
          {notice ? <Notice text={notice} /> : null}
          {week && !!weekChangeError && <Notice text={weekChangeError} alert />}
          {week ? weekError ? <><Notice text={weekError} alert /><Button title={t.retry} variant="secondary" onPress={loadWeek} /></>
            : plan && profileId ? <WeekPlan plan={plan} profileId={profileId} onChange={updateWeekPlan} />
            : <Notice text={plan === null ? t.plan.empty : t.loading} />
          : status === "ready" && preview ? <View style={ui.list}>
            {preview.exercises.map((item, index) =>
              <ButtonSurface key={`${item.exercise_id}-${index}`} accessibilityRole="link" accessibilityLabel={`${number.format(index + 1)}. ${item.name_vi}`} style={ui.exercise}
                pressedStyle={ui.exercisePressed}
                onPress={() => router.push({ pathname: "/exercise/[exerciseId]", params: { exerciseId: item.exercise_id } })}>
                <View style={ui.thumbnail}>
                  {item.image_url && apiUrl ? <Image source={{ uri: apiUrl + item.image_url }} style={ui.thumbnailImage} accessible={false} />
                    : <Icon name="workout" color={theme.primaryStrong} />}
                  <View style={ui.badge}><Text style={ui.badgeText}>{number.format(index + 1)}</Text></View>
                </View>
                <View style={{ flex: 1, gap: 6, alignItems: "flex-start" }}>
                  <Text style={ui.exerciseName}>{item.name_vi}</Text>
                  {item.prescription && <Text style={ui.dose}>{dose(item.prescription)}</Text>}
                </View>
                <Icon name="back" size={18} color={theme.muted} style={{ transform: [{ rotate: "180deg" }] }} />
              </ButtonSurface>)}
          </View> : <View style={styles.panel}>{actions}</View>}
          <Text style={styles.muted}>{t.medicalNote}</Text>
        </View>
      </Screen>
      {!week && status === "ready" && preview && <View style={[ui.dock, { paddingLeft: 16 + left, paddingRight: 16 + right }]}>
        <Button title={copy.startTraining} busy={busy} leadingIcon="play" minimumHeight={56}
          onPress={() => { void impactAsync(ImpactFeedbackStyle.Medium).catch(() => undefined); void send({ action: "start" }); }} />
      </View>}
      <FitTabBar active="workout" />
    </View>;
  }

  if (custom && workout) {
    const centered = status === "effort" || complete;
    return <View style={[styles.background, { flex: 1 }, restScreen && ui.restBackground]}>
      {dialog}
      <ScrollView contentContainerStyle={[ui.sessionPage,
        { paddingTop: top + 12, paddingLeft: 16 + left, paddingRight: 16 + right, paddingBottom: 16 },
        restScreen && { flexGrow: 1 }]}>
        <View style={restScreen ? ui.restSession : [styles.panel, ui.session]}>
          {moving && <View style={{ gap: 8 }}>
            <View style={ui.progressHeading}>
              <Text style={[ui.trackLabel, restScreen && ui.restProgress]}>{progressText}</Text>
              {restScreen && <ButtonSurface accessibilityLabel={copy.back} style={styles.iconButton} onPress={() => router.dismissTo("/")}>
                <Icon name="close" color={theme.text} />
              </ButtonSurface>}
            </View>
            <View style={[ui.track, { flexWrap: fontScale > 1.5 ? "wrap" : "nowrap" }]} accessible={false}>
              {Array.from({ length: workout.exercise_count ?? 0 }, (_, index) => <TrackStep key={index} water={restScreen}
                state={index + 1 < (workout.exercise_number ?? 0) ? "done" : index + 1 === workout.exercise_number ? "current" : undefined} />)}
            </View>
          </View>}
          {!restScreen && <Text accessibilityRole="header" style={[ui.sessionTitle, centered && ui.center]}>{title}</Text>}
          {error ? <Notice text={error} alert /> : null}
          {notice ? <Notice text={notice} /> : null}
          {actions}
        </View>
        {!restScreen && <Text style={styles.muted}>{t.medicalNote}</Text>}
      </ScrollView>
      {dock}
      {!restScreen && <FitTabBar active="workout" />}
    </View>;
  }

  return <View style={[styles.background, { flex: 1, paddingTop: hideHeader ? top : 0 }, restScreen && ui.restBackground]}>
    {dialog}
    <Screen tabbed={simple === false} style={restScreen ? { backgroundColor: "transparent" } : undefined}><View style={restScreen ? ui.restSession : styles.panel}>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      {error ? <Notice text={error} alert large={simple} /> : null}
      {notice ? <Notice text={notice} large={simple} /> : null}
      {actions}
    </View></Screen>
    {dock}
    {simple === false && <FitTabBar active="workout" />}
  </View>;
}

// nnkienn: bố cục từ tổng quan buổi tới dải nghỉ màu xanh
const createUi = (theme: FitTheme) => StyleSheet.create({
  hero: { ...dawnGradient(theme), borderRadius: theme.radius, overflow: "hidden" },
  heroImage: { width: "100%", aspectRatio: 2 },
  heroCopy: { padding: 16, gap: 8 },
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
  dose: { color: theme.accentText, fontSize: 13, fontWeight: "600", paddingHorizontal: 9, paddingVertical: 3, borderRadius: theme.buttonRadius,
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

// nnkienn: một đoạn tiến độ chuỗi bài, đoạn hiện tại tự lấp đầy khi vào bài
function TrackStep({ state, water }: { state?: "done" | "current"; water: boolean }) {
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
function SetTracker({ label, done, planned = 0, format }: { label: string; done: number; planned?: number; format: (value: number) => string }) {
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
function RestClock({ time, simple = false }: { time: string; simple?: boolean }) {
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
function EffortTile({ level, label, checked, disabled, onPress }: {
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
function DoneBadge({ total, label, simple = false }: { total: string; label: string; simple?: boolean }) {
  const { theme } = useFitAppearance();
  const styles = useFitStyles();
  return <View style={{ alignItems: "center", gap: 8 }} accessible accessibilityLabel={`${label} ${total}`}>
    <FitMascotIdle size={92} celebrate />
    <Text style={{ color: theme.text, fontSize: 56, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{total}</Text>
    <Text style={simple ? styles.simpleBody : styles.body}>{label}</Text>
  </View>;
}

// nnkienn: các lựa chọn có tên, vai trò và trạng thái đọc được trên thiết bị
function WorkoutChoice({ label, checked, large, onPress, disabled }: {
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
