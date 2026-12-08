import { router, useFocusEffect, useNavigation } from "expo-router";
import { impactAsync, ImpactFeedbackStyle } from "expo-haptics";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, Image, ImageBackground, Linking, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/ui/typography";
import { apiData, FitApiError, formatPlanDate, formatRestTime, previewWorkoutSwap, type components, type FitTheme } from "@nyxara-fit/shared";
import { useFitAppearance, useThemeStyle } from "@/components/ui/appearance";
import { apiUrl, nativeApi, nativeError } from "@/client/api";
import { FitTabBar } from "@/components/navigation/fit-tab-bar";
import { useLanguage } from "@/components/localization/language";
import { ButtonSurface, Button, Icon, Notice, Rise, Screen, useFitStyles, useReducedMotion } from "@/components/ui/primitives";
import { ChangeOptions } from "../components/change-options";
import { WeekPlan } from "../components/week-plan";

const gymPhoto = require("../../../../../web/public/images/nyxara-fit-gym-workout.webp");
const shadeBottom = require("../../../../../../packages/shared/assets/shade-bottom.png");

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
  const { top, bottom } = useSafeAreaInsets();
  const navigation = useNavigation();
  const copy = t.workout;
  const [workout, setWorkout] = useState<Workout>();
  const [profileId, setProfileId] = useState<string>();
  const [week, setWeek] = useState(false);
  const [plan, setPlan] = useState<components["schemas"]["Plan"] | null>();
  const [weekError, setWeekError] = useState("");
  const [simple, setSimple] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [painStep, setPainStep] = useState<"screen" | "location">();
  const [pain, setPain] = useState<Pain>();
  const [effort, setEffort] = useState<Effort>();
  const [urgent, setUrgent] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [steps, setSteps] = useState<string[]>();
  const [alternatives, setAlternatives] = useState<components["schemas"]["ExerciseAlternatives"]>();
  const sending = useRef(false);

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
    try {
      setPlan(apiData(await nativeApi.GET("/plans/{profile_id}", { params: { path: { profile_id: profileId } } })));
    } catch (failure) {
      setWeekError(nativeError(failure, { error: t.setup.loadError, sessionExpired: t.sessionExpired }));
    }
  }

  const resting = workout?.status === "rest" && !painStep && !urgent;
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
  const back = <Button title={copy.back} large={simple} variant="secondary" onPress={() => router.dismissTo("/")} />;
  const title = urgent || status === "stopped" ? copy.stopped
    : painStep === "screen" ? copy.safetyQuestion : painStep === "location" ? copy.painPrompt
    : alternatives ? t.planEdit.replace
    : status === "rest" ? copy.rest : status === "exercise" && current ? current.name_vi
    : status === "effort" ? copy.effortTitle : status === "complete" ? copy.done : copy.title;
  const progressText = `${copy.exercise} ${number.format(workout?.exercise_number ?? 0)} ${copy.of} ${number.format(workout?.exercise_count ?? 0)}`;
  const progress = <Text style={body}>{progressText}</Text>;
  const setsDone = current?.sets_completed ?? 0;
  const sets = <Text style={body}>{simple ? copy.roundCount : copy.setCount} {setsDone}</Text>;
  const nextLabel = workout?.exercise_number === workout?.exercise_count ? copy.endExercises : copy.next;
  const setTracker = current && <SetTracker label={copy.setCount} done={setsDone} planned={current.prescription?.sets} format={number.format} />;
  const moreActions = <View style={ui.more}>
    <View style={{ flex: 1 }}><Button title={t.planEdit.replace} variant="secondary" disabled={busy} onPress={openSwap} /></View>
    <View style={{ flex: 1 }}><Button title={nextLabel} variant="secondary" disabled={busy} onPress={() => send({ action: "next" })} /></View>
  </View>;
  const mainAction = (label: string, command: Command) => <ButtonSurface accessibilityLabel={label} disabled={busy}
    onPress={() => { void impactAsync(ImpactFeedbackStyle.Medium).catch(() => undefined); void send(command); }}
    style={[styles.button, styles.primary, ui.main]} pressedStyle={styles.primaryPressed}>
    <Text style={[styles.buttonText, styles.primaryText, { fontSize: 17 }]}>{label}</Text>
  </ButtonSurface>;
  let actions;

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
          key={option} label={choices[option]} checked={pain === option} large={simple}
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
      {progress}
      <Text style={body}>{current.explanation}</Text>
      {steps?.map((step, index) => <Text style={body} key={index}>{index + 1}. {step}</Text>)}
      {sets}
      <Button title={copy.recordRound} large disabled={busy} onPress={() => send({ action: "record_set" })} />
      <Button title={copy.pain} large variant="secondary" disabled={busy} onPress={() => setPainStep("screen")} />
    </> : <>
      {current.prescription && <Text style={ui.target}>{dose(current.prescription)}</Text>}
      {setTracker}
      <Text style={ui.tip}>{current.explanation}</Text>
      {mainAction(copy.recordSet, { action: "record_set" })}
      {moreActions}
      <View style={ui.foot}>
        <ButtonSurface accessibilityRole="link" style={ui.guide} onPress={() => router.push({
          pathname: "/exercise/[exerciseId]", params: { exerciseId: current.exercise_id },
        })}><Text style={styles.link}>{t.exercise}</Text></ButtonSurface>
        <ButtonSurface accessibilityLabel={copy.pain} disabled={busy} onPress={() => setPainStep("screen")}
          style={[styles.button, ui.pain]} pressedStyle={styles.destructivePressed}>
          <Text style={[styles.buttonText, styles.destructiveText]}>{copy.pain}</Text>
        </ButtonSurface>
      </View>
    </>;
  } else if (status === "rest" && current && workout?.rest_started_at) {
    const clock = formatRestTime(workout.rest_started_at, now);
    actions = simple ? <>
      {progress}
      <Text style={body}>{current.name_vi}</Text>
      <Text style={[styles.title, { fontVariant: ["tabular-nums"], fontSize: 48 }]}>{clock}</Text>
      {sets}
      <Button title={copy.resume} large disabled={busy} onPress={() => send({ action: "resume" })} />
      <Button title={nextLabel} large variant="secondary" disabled={busy} onPress={() => send({ action: "next" })} />
    </> : <>
      <RestClock time={clock} />
      <Text style={ui.sub}>{current.name_vi}</Text>
      {setTracker}
      {mainAction(copy.resume, { action: "resume" })}
      {moreActions}
    </>;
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
      {simple ? <Button title={copy.save} large disabled={busy} onPress={save} />
        : <ButtonSurface accessibilityLabel={copy.save} disabled={busy} onPress={save}
          style={[styles.button, styles.primary, ui.main]} pressedStyle={styles.primaryPressed}>
          <Text style={[styles.buttonText, styles.primaryText, { fontSize: 17 }]}>{copy.save}</Text>
        </ButtonSurface>}
    </>;
  } else if (status === "complete") {
    actions = simple ? <><Text style={body}>{copy.totalRounds} {workout?.completed_sets ?? 0}</Text>{back}</>
      : <DoneBadge total={number.format(workout?.completed_sets ?? 0)} label={copy.totalSets} />;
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
  const custom = !simple && !!workout;
  const overview = custom && !urgent && !painStep && !alternatives
    && (status === "ready" || status === "rest_day" || status === "no_exercises" || status === "no_plan" || status === "complete");
  const moving = !urgent && !painStep && !alternatives && (status === "exercise" || status === "rest");
  useLayoutEffect(() => { navigation.setOptions({ headerShown: !custom }); }, [navigation, custom]);

  if (overview && workout) {
    return <View style={{ flex: 1, backgroundColor: theme.background }}>
      <ScrollView contentContainerStyle={ui.page}>
        <ImageBackground source={gymPhoto} resizeMode="cover" style={[ui.hero, { paddingTop: top + 16 }]} imageStyle={ui.heroImage}>
          <Image source={shadeBottom} resizeMode="stretch" style={[StyleSheet.absoluteFill, ui.heroImage]} accessible={false} />
          <Rise delay={60} style={ui.heroCopy}>
            <Text style={ui.heroKicker}>{formatPlanDate(workout.day, locale)}{preview && ` · ${t.plan.session} ${number.format(preview.session_number)}/${number.format(preview.session_count)}`}</Text>
            <Text accessibilityRole="header" style={ui.heroTitle}>{title}</Text>
            {preview && <View style={ui.tags}>
              <View style={ui.tag}><Icon name="workout" size={15} color={theme.onInk} />
                <Text style={ui.tagText}>{t.dashboard.exerciseCount.replace("{count}", number.format(preview.exercises.length))}</Text></View>
              <View style={ui.tag}><Text style={ui.tagText}>{t.profileForm.settings[preview.setting]}</Text></View>
            </View>}
          </Rise>
        </ImageBackground>
        <View style={ui.body}>
          <View style={ui.segment} accessibilityRole="tablist">
            {([[false, t.dashboard.today], [true, copy.wholeWeek]] as const).map(([value, label]) => <ButtonSurface key={label}
              accessibilityRole="tab" accessibilityState={{ selected: week === value }}
              onPress={() => { setWeek(value); if (value && !week) void loadWeek(); }}
              style={[ui.segmentItem, week === value && ui.segmentActive]} pressedStyle={ui.segmentActive}>
              <Text style={[ui.segmentText, week === value && ui.segmentTextActive]}>{label}</Text>
            </ButtonSurface>)}
          </View>
          {error ? <Notice text={error} alert /> : null}
          {notice ? <Notice text={notice} /> : null}
          {week ? weekError ? <><Notice text={weekError} alert /><Button title={t.retry} variant="secondary" onPress={loadWeek} /></>
            : plan && profileId ? <WeekPlan plan={plan} profileId={profileId} onChange={next => { setPlan(next); void load(); }} />
            : <Notice text={plan === null ? t.plan.empty : t.loading} />
          : status === "ready" && preview ? <View style={ui.list}>
            {preview.exercises.map((item, index) => <Rise key={`${item.exercise_id}-${index}`} delay={120 + index * 60}>
              <ButtonSurface accessibilityRole="link" accessibilityLabel={`${number.format(index + 1)}. ${item.name_vi}`} style={ui.exercise}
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
              </ButtonSurface>
            </Rise>)}
          </View> : <Rise style={[styles.panel, ui.state]}>{actions}</Rise>}
          <Text style={styles.muted}>{t.medicalNote}</Text>
        </View>
      </ScrollView>
      {!week && status === "ready" && <Rise delay={260} style={[ui.dock, { bottom: 84 + Math.max(10, bottom) }]}>
        <Breathe>
          <ButtonSurface accessibilityLabel={copy.startTraining} disabled={busy}
            onPress={() => { void impactAsync(ImpactFeedbackStyle.Medium).catch(() => undefined); void send({ action: "start" }); }}
            style={[styles.button, styles.primary, ui.start]} pressedStyle={styles.primaryPressed}>
            <Icon name="play" size={16} color={theme.primaryText} />
            <Text style={[styles.buttonText, styles.primaryText, { fontSize: 17 }]}>{copy.startTraining}</Text>
          </ButtonSurface>
        </Breathe>
      </Rise>}
      <FitTabBar active="workout" />
    </View>;
  }

  if (custom && workout) {
    // nnkienn: thẻ bài hiện tại chế độ Tiêu chuẩn: tiến độ chuỗi bài, mục tiêu, chấm hiệp và nút chính lớn
    const centered = status === "rest" || status === "effort";
    return <View style={{ flex: 1, backgroundColor: theme.background }}>
      <ScrollView contentContainerStyle={[ui.sessionPage, { paddingTop: top + 16 }]}>
        <Rise key={`${status}-${current?.exercise_id ?? ""}-${painStep ?? ""}-${alternatives ? 1 : 0}`} style={[styles.panel, ui.session]}>
          {moving && <View style={{ gap: 8 }}>
            <Text style={ui.trackLabel}>{progressText}</Text>
            <View style={ui.track} accessible={false}>
              {Array.from({ length: workout.exercise_count ?? 0 }, (_, index) => <TrackStep key={index}
                state={index + 1 < (workout.exercise_number ?? 0) ? "done" : index + 1 === workout.exercise_number ? "current" : undefined} />)}
            </View>
          </View>}
          <Text accessibilityRole="header" style={[ui.sessionTitle, centered && { textAlign: "center" }]}>{title}</Text>
          {error ? <Notice text={error} alert /> : null}
          {notice ? <Notice text={notice} /> : null}
          {actions}
        </Rise>
        <Text style={styles.muted}>{t.medicalNote}</Text>
      </ScrollView>
      <FitTabBar active="workout" />
    </View>;
  }

  return <View style={{ flex: 1, backgroundColor: theme.background }}>
    <Screen><View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      {error ? <Notice text={error} alert large={simple} /> : null}
      {notice ? <Notice text={notice} large={simple} /> : null}
      {actions}
    </View></Screen>
    {!simple && <FitTabBar active="workout" />}
  </View>;
}

// nnkienn: ảnh buổi tập bo đáy, danh sách bài dạng thẻ có số thứ tự, thẻ đang tập và nút chính cố định trên thanh tab
const createUi = (theme: FitTheme) => StyleSheet.create({
  page: { paddingBottom: 96 },
  hero: { minHeight: 270, justifyContent: "flex-end", backgroundColor: theme.ink, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, overflow: "hidden" },
  heroImage: { borderBottomLeftRadius: 28, borderBottomRightRadius: 28 },
  heroCopy: { padding: 20, paddingBottom: 22, gap: 8 },
  heroKicker: { color: theme.onInk, fontSize: 12, fontWeight: "800", letterSpacing: .8, textTransform: "uppercase", opacity: .9 },
  heroTitle: { color: "#fff", fontSize: 32, fontWeight: "800", letterSpacing: -1.1, lineHeight: 36 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 2 },
  tag: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 99,
    backgroundColor: "rgba(255, 255, 255, 0.16)", borderWidth: 1, borderColor: "rgba(255, 255, 255, 0.22)" },
  tagText: { color: theme.onInk, fontSize: 13, fontWeight: "700" },
  body: { width: "100%", maxWidth: 760, alignSelf: "center", padding: 16, gap: 14 },
  segment: { flexDirection: "row", padding: 4, gap: 4, borderRadius: 16, backgroundColor: theme.track },
  segmentItem: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: "transparent" },
  segmentActive: { backgroundColor: theme.surface, boxShadow: "0 1px 3px rgba(17, 24, 39, 0.1)" },
  segmentText: { color: theme.muted, fontSize: 15, fontWeight: "700" },
  segmentTextActive: { color: theme.text },
  list: { gap: 10 },
  exercise: { flexDirection: "row", alignItems: "center", gap: 14, padding: 10, paddingRight: 14, borderRadius: 20,
    backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.surfaceBorder, boxShadow: "0 1px 2px rgba(0, 0, 0, 0.04), 0 6px 18px rgba(0, 0, 0, 0.05)" },
  exercisePressed: { backgroundColor: theme.raised },
  thumbnail: { width: 68, height: 68, borderRadius: 15, alignItems: "center", justifyContent: "center",
    backgroundColor: "#fff", borderWidth: 1, borderColor: theme.border },
  thumbnailImage: { width: "92%", height: "92%", resizeMode: "contain" },
  badge: { position: "absolute", top: -6, left: -6, minWidth: 24, height: 24, paddingHorizontal: 5, borderRadius: 12,
    alignItems: "center", justifyContent: "center", backgroundColor: theme.primary, borderWidth: 2, borderColor: theme.surface },
  badgeText: { color: theme.primaryText, fontSize: 12, fontWeight: "800" },
  exerciseName: { color: theme.text, fontSize: 16, fontWeight: "700" },
  dose: { color: theme.primaryStrong, fontSize: 13, fontWeight: "700", paddingHorizontal: 9, paddingVertical: 3, borderRadius: 99,
    backgroundColor: theme.soft, overflow: "hidden" },
  state: { alignItems: "stretch" },
  dock: { position: "absolute", left: 16, right: 16, alignItems: "center" },
  start: { width: "100%", maxWidth: 480, minHeight: 58, borderRadius: 999, boxShadow: "0 10px 24px rgba(11, 125, 110, 0.38)" },
  sessionPage: { width: "100%", maxWidth: 560, alignSelf: "center", padding: 16, gap: 16 },
  session: { gap: 16, padding: 20, borderRadius: 28 },
  sessionTitle: { color: theme.text, fontSize: 28, fontWeight: "800", letterSpacing: -.8, lineHeight: 33 },
  trackLabel: { color: theme.primaryStrong, fontSize: 12, fontWeight: "800", letterSpacing: .8, textTransform: "uppercase" },
  track: { flexDirection: "row", gap: 5 },
  target: { alignSelf: "flex-start", color: theme.primaryStrong, fontSize: 16, fontWeight: "800", paddingHorizontal: 13, paddingVertical: 7,
    borderRadius: 99, backgroundColor: theme.soft, overflow: "hidden" },
  tip: { color: theme.muted, fontSize: 15, lineHeight: 23, paddingLeft: 12, borderLeftWidth: 3, borderLeftColor: theme.accentOutline },
  sub: { color: theme.muted, fontSize: 16, fontWeight: "700", textAlign: "center" },
  main: { minHeight: 60, borderRadius: 999, boxShadow: "0 10px 24px rgba(11, 125, 110, 0.32)" },
  more: { flexDirection: "row", gap: 10 },
  foot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  guide: { minHeight: 44, justifyContent: "center", paddingHorizontal: 4, backgroundColor: "transparent" },
  pain: { borderRadius: 999, paddingHorizontal: 20, backgroundColor: theme.dangerSurface, borderWidth: 1.5, borderColor: theme.danger },
  efforts: { gap: 10 },
});

// nnkienn: một đoạn tiến độ chuỗi bài, đoạn hiện tại tự lấp đầy khi vào bài
function TrackStep({ state }: { state?: "done" | "current" }) {
  const { theme } = useFitAppearance();
  const reduce = useReducedMotion();
  const [fill] = useState(() => new Animated.Value(state === "done" ? 1 : 0));
  useEffect(() => {
    if (!state) return;
    if (reduce || state === "done") { fill.setValue(1); return; }
    const motion = Animated.timing(fill, { toValue: 1, duration: 700, delay: 150, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    motion.start();
    return () => motion.stop();
  }, [fill, reduce, state]);
  return <View style={{ flex: 1, height: 6, borderRadius: 3, overflow: "hidden", backgroundColor: theme.track }}>
    <Animated.View style={{ flex: 1, borderRadius: 3, backgroundColor: theme.primary, transformOrigin: "left", transform: [{ scaleX: fill }] }} />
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
      <Text style={{ color: theme.text, fontSize: 30, fontWeight: "800", fontVariant: ["tabular-nums"] }}>
        {format(done)}{!!planned && <Text style={{ color: theme.muted, fontSize: 17, fontWeight: "700" }}>/{format(planned)}</Text>}
      </Text>
    </View>
    {total > 0 && <View style={{ flexDirection: "row", gap: 7 }}>
      {Array.from({ length: total }, (_, index) => <SetDot key={index} done={index < done} />)}
    </View>}
  </View>;
}

function SetDot({ done }: { done: boolean }) {
  const { theme } = useFitAppearance();
  const reduce = useReducedMotion();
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

// nnkienn: đồng hồ nghỉ đặt giữa hai vòng thở
function RestClock({ time }: { time: string }) {
  const { theme } = useFitAppearance();
  const reduce = useReducedMotion();
  const [breath] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(breath, { toValue: 1, duration: 2000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(breath, { toValue: 0, duration: 2000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [breath, reduce]);
  const outer = { transform: [{ scale: breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] }) }],
    opacity: breath.interpolate({ inputRange: [0, 1], outputRange: [1, .6] }) };
  return <View style={{ alignSelf: "center", width: 220, height: 220, alignItems: "center", justifyContent: "center" }}>
    <Animated.View style={[StyleSheet.absoluteFill, outer, { borderRadius: 110, borderWidth: 2, borderColor: theme.accentOutline }]} />
    <View style={{ width: 176, height: 176, borderRadius: 88, alignItems: "center", justifyContent: "center",
      backgroundColor: theme.surface, borderWidth: 10, borderColor: theme.soft }}>
      <Text style={{ color: theme.text, fontSize: 50, fontWeight: "800", letterSpacing: -1, fontVariant: ["tabular-nums"] }}>{time}</Text>
    </View>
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

// nnkienn: dấu xong buổi nảy lên cùng tổng số hiệp
function DoneBadge({ total, label }: { total: string; label: string }) {
  const { theme } = useFitAppearance();
  const reduce = useReducedMotion();
  const [pop] = useState(() => new Animated.Value(reduce ? 1 : 0));
  useEffect(() => {
    if (reduce) { pop.setValue(1); return; }
    const motion = Animated.spring(pop, { toValue: 1, friction: 5, tension: 120, delay: 150, useNativeDriver: true });
    motion.start();
    return () => motion.stop();
  }, [pop, reduce]);
  return <View style={{ alignItems: "center", gap: 8, paddingVertical: 6 }} accessible accessibilityLabel={`${label} ${total}`}>
    <Animated.View style={{ width: 76, height: 76, borderRadius: 38, alignItems: "center", justifyContent: "center",
      backgroundColor: theme.soft, borderWidth: 3.5, borderColor: theme.primary, transform: [{ scale: pop }] }}>
      <Text style={{ color: theme.primary, fontSize: 36, fontWeight: "800" }}>✓</Text>
    </Animated.View>
    <Text style={{ color: theme.text, fontSize: 46, fontWeight: "800", fontVariant: ["tabular-nums"] }}>{total}</Text>
    <Text style={{ color: theme.muted, fontSize: 16, fontWeight: "700" }}>{label}</Text>
  </View>;
}

// nnkienn: nút bắt đầu phồng nhẹ theo nhịp để mời bấm
function Breathe({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion();
  const [beat] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.delay(1400),
      Animated.timing(beat, { toValue: 1, duration: 450, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(beat, { toValue: 0, duration: 650, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [beat, reduce]);
  return <Animated.View style={{ width: "100%", alignItems: "center", transform: [{ scale: beat.interpolate({ inputRange: [0, 1], outputRange: [1, 1.025] }) }] }}>
    {children}
  </Animated.View>;
}

// nnkienn: các lựa chọn có tên, vai trò và trạng thái đọc được trên thiết bị
function WorkoutChoice({ label, checked, large, onPress, disabled }: {
  label: string; checked: boolean; large: boolean; onPress: () => void; disabled: boolean;
}) {
  const { theme } = useFitAppearance();
  const styles = useFitStyles();
  return <ButtonSurface accessibilityRole="radio" accessibilityState={{ checked }}
    onPress={onPress} disabled={disabled} style={[styles.row, {
      minHeight: large ? theme.buttonLargeHeight : theme.buttonHeight, padding: 9, justifyContent: "center", borderWidth: 1,
      borderColor: checked ? theme.primaryStrong : theme.inputBorder,
      backgroundColor: checked ? theme.soft : theme.surface,
    }]}>
    <Text style={large ? styles.simpleBody : styles.body}>{checked ? "✓ " : "○ "}{label}</Text>
  </ButtonSurface>;
}
