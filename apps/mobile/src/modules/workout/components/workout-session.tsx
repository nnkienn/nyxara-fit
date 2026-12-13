import { router } from "expo-router";
import { impactAsync,ImpactFeedbackStyle } from "expo-haptics";
import { useLayoutEffect, useState, type ReactNode } from "react";
import { Linking, ScrollView, Switch, View } from "react-native";
import { Text, TextInput } from "@/components/ui/typography";
import { useHoldTimer } from "../../../../../web/src/modules/workout/session-tools";
import { doseLabel, highlightLabel, previousLabel, resultLabel } from "../../../../../../packages/shared/src/copy/workout";
import { loadFields, readLoad } from "../../../../../../packages/shared/src/plan-edits";
import { advancePrompt, finishQuestion, recordSetInput, restOptions, workoutSummary,
  type InitialLoad, type RestAction, type WorkoutCommand } from "../../../../../../packages/shared/src/workout-clock";
import { formatRestTime } from "@nyxara-fit/shared";
import { FitTabBar } from "@/components/navigation/fit-tab-bar";
import { ButtonSurface,Button,Icon,Notice,Screen } from "@/components/ui/primitives";
import { ChangeOptions } from "../components/change-options";
import { LoadInputs, WeekPlan } from "../components/week-plan";
import { WeekDots, WeekReport } from "../components/week-progress";
import { WeeklyNutrition } from "@/modules/journal/components/weekly-nutrition";

import type { Pain, useWorkout } from "../hooks/use-workout";
import { TrackStep,SetTracker,RestClock,EffortTile,DoneBadge,WorkoutChoice } from "./workout-controls";

import { FreeActivity } from "./free-activity";
import { WorkoutOverview } from "./workout-overview";

const efforts = [1, 2, 3] as const;

// nnkienn: ghép giao diện tổng quan và các bước trong buổi tập
export function WorkoutSession({ model }: { model: ReturnType<typeof useWorkout> }) {
  const {
    simple, styles, workout, locale, copy, t, easy, urgent, pending, discardConflict, painStep, alternatives, askConfirmation,
    send, setPainStep, busy, error, notice, setError, setUrgent, pain, setPain, resting, now, setAlternatives,
    steps, ui, openSwap, effort, setEffort, progress,
    setReportOpen, load, navigation, plan, setPlan, setWeekChangeError, left, right, bottom, reportOpen,
    complete, terminal, idle, top, week, setWeek, loadWeek, weekError, profileId, weekChangeError, theme, dialog, fontScale,
  } = model;
  const [reps, setReps] = useState("");
  const [weight, setWeight] = useState<string>();
  const [fields, setFields] = useState(loadFields);
  const [initialLoad, setInitialLoad] = useState<InitialLoad | null>();
  const [early, setEarly] = useState(false);
  const [moveOn, setMoveOn] = useState(false);

  const body = simple ? styles.simpleBody : styles.body;
  const status = workout?.status;
  const current = workout?.exercise;
  const number = new Intl.NumberFormat(locale);
  const rest = workout && restOptions(workout, copy, !!simple, number);
  const summary = workout && workoutSummary(workout, t, locale);
  const settingLoad = !simple && current?.needs_initial_load && initialLoad === undefined;
  const target = current?.prescription ?? initialLoad;
  const kg = weight ?? String(target?.weight_kg ?? "");
  const nextExercise = workout?.exercise_number && workout.preview?.exercises[workout.exercise_number];
  const back = <Button title={simple ? t.back : copy.back} large={simple} variant="secondary" onPress={() => router.dismissTo("/")} />;
  const stopped = urgent || status === "stopped";
  const title = stopped ? copy.stopped
    : painStep === "screen" ? copy.safetyQuestion : painStep === "location" ? copy.painPrompt
    : alternatives ? t.planEdit.replace
    : early ? copy.early : status === "rest" ? copy.rest
    : status === "exercise" && current ? current.name_vi
    : status === "effort" ? copy.effortTitle : complete ? copy.done : status === "ended" ? (simple ? copy.noSets : copy.overviewTitles.ended) : copy.title;
  const progressText = `${copy.exercise} ${number.format(workout?.exercise_number ?? 0)} ${copy.of} ${number.format(workout?.exercise_count ?? 0)}`;
  const simpleProgress = <Text style={body}>{progressText}</Text>;
  const timed = !!current?.prescription?.hold_seconds;
  const timer = useHoldTimer(timed && status === "exercise" && !early && !painStep && !alternatives && !stopped);
  const clockText = copy.seconds.replace("{count}", number.format(timer.seconds));
  const timerLabel = timer.running ? copy.stopTimer : copy.startTimer;

  // nnkienn: dừng đồng hồ và xác nhận thời gian thực trước khi ghi
  async function recordRound() {
    const seconds = timed ? timer.toggle() : undefined;
    if (timed && !seconds) return;
    const title = seconds ? easy.workout.confirmTime : easy.workout.confirmRound;
    const detail = seconds ? copy.seconds.replace("{count}", number.format(seconds)) : current?.name_vi;
    if (await askConfirmation({ title, detail, actionLabel: copy.agree, cancelLabel: t.back, large: simple }) === "confirmed") {
      sendWithFeedback({ action: "record_set", seconds });
    }
  }
  const setsDone = current?.sets_completed ?? 0;
  const sets = <Text style={body}>{copy.roundCount} <Text style={{ fontVariant: ["tabular-nums"] }}>{number.format(setsDone)}</Text></Text>;
  const nextLabel = workout?.exercise_number === workout?.exercise_count ? copy.endExercises : copy.next;
  const setTracker = current && <SetTracker label={copy.setCount} done={setsDone} planned={target?.sets} format={number.format} />;
  // nnkienn: xác nhận chuyển bài và số bài chưa tập trên phiên bản đã xem
  async function advance(action: RestAction) {
    if (!workout) return;
    const prompt = advancePrompt(workout, copy, number, !!simple, action);
    if (prompt && await askConfirmation({
      ...prompt, cancelLabel: t.back, actionLabel: copy.agree, large: simple,
    }) !== "confirmed") return;
    sendWithFeedback({ action });
  }

  // nnkienn: ghi số lần thực tế cùng mức tự đặt nếu có
  function recordSet() {
    const command = recordSetInput(reps, kg, initialLoad);
    if (!command) { setError(copy.invalidSet); return; }
    sendWithFeedback(command);
  }

  // nnkienn: chuyển sang màn xác nhận riêng, chưa lưu cho tới khi bấm lưu
  function endEarly() {
    setError("");
    setEarly(true);
  }
  const earlyControl = simple ? <View style={ui.actionRow}>
    <Text style={[body, ui.actionColumn]}>{copy.early}</Text>
    <Switch hitSlop={14} accessibilityLabel={copy.early} value={early} onValueChange={endEarly} disabled={busy} />
  </View> : <Button style={resting ? ui.actionColumn : undefined} title={copy.early} variant="secondary" disabled={busy} onPress={endEarly} />;
  const details = current && <>
    {target && <Text style={simple ? body : ui.target}>{doseLabel(t, number, target, simple)}</Text>}
    {!!current.previous_sets?.length && <Text style={body}>{copy.previous} · {previousLabel(t, number, current.previous_sets)}</Text>}
    {!!current.load_reason && <Text style={body}>{current.load_reason}</Text>}
  </>;

  // nnkienn: mở cùng bước sàng lọc đau khi đang tập hoặc đang nghỉ
  const reportPain = () => { setError(""); setPainStep("screen"); };
  const painAction = <Button title={copy.pain} large={simple} variant="destructive" disabled={busy} onPress={reportPain} />;
  // nnkienn: phản hồi chạm cho thao tác ghi hiệp và tiếp tục tập
  function sendWithFeedback(command: WorkoutCommand) {
    void impactAsync(ImpactFeedbackStyle.Medium).catch(() => undefined);
    void send(command);
  }
  let actions: ReactNode;
  let pinnedActions: ReactNode;

  if (stopped) {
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
  } else if (pending) {
    actions = <>
      <Notice text={pending === "waiting" ? copy.pendingSet : copy.syncConflict} alert large={simple} />
      {pending === "conflict" && <Button title={copy.discardSet} large={simple} variant="secondary" onPress={discardConflict} />}
      {current && painAction}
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
  } else if (!early && status === "exercise" && current) {
    actions = simple ? <>
      {simpleProgress}
      {details}
      <Text style={body}>{current.explanation}</Text>
      {steps?.map((step, index) => <Text style={body} key={index}>{index + 1}. {step}</Text>)}
      {sets}
      {timed && <Text style={styles.title}>{clockText}</Text>}
      {earlyControl}
    </> : <>
      {details}
      <Text style={ui.tip}>{current.explanation}</Text>
      {timed ? <>
        {setTracker}
        <Text style={[styles.title, ui.center]}>{clockText}</Text>
      </> : settingLoad ? <>
        <Text style={styles.header}>{copy.initialTitle}</Text>
        <LoadInputs values={fields} busy={busy} onChange={setFields} />
        <Button title={copy.setLoad} disabled={busy} onPress={() => {
          const load = readLoad(fields);
          if (!load) { setError(copy.invalidLoad); return; }
          setError("");
          setInitialLoad(load);
        }} />
        <Button title={copy.logOnly} variant="secondary" disabled={busy}
          onPress={() => { setError(""); setInitialLoad(null); }} />
      </> : <>
        {setTracker}
        <Text style={styles.muted}>{copy.setDetails}</Text>
        <View style={ui.actionRow}>
          <View style={ui.actionColumn}>
            <Text style={styles.body}>{copy.actualReps}</Text>
            <TextInput accessibilityLabel={copy.actualReps} style={styles.input} editable={!busy}
              keyboardType="number-pad" value={reps} onChangeText={setReps} />
          </View>
          <View style={ui.actionColumn}>
            <Text style={styles.body}>{t.planEdit.weight}</Text>
            <TextInput accessibilityLabel={t.planEdit.weight} style={styles.input} editable={!busy}
              keyboardType="decimal-pad" value={kg} onChangeText={setWeight} />
          </View>
        </View>
      </>}
      <View style={ui.actionRow}>
        <Button style={ui.actionColumn} title={t.planEdit.replace} variant="secondary" disabled={busy} onPress={openSwap} />
        <Button style={ui.actionColumn} title={nextLabel} variant="secondary" disabled={busy} onPress={() => advance("next")} />
      </View>
      {earlyControl}
      <ButtonSurface accessibilityRole="link" style={ui.guide} onPress={() => router.push({
        pathname: "/exercise/[exerciseId]", params: { exerciseId: current.exercise_id },
      })}><Text style={styles.link}>{t.exercise}</Text></ButtonSurface>
    </>;
    pinnedActions = <>
      {simple || timed ? <Button title={timed ? timerLabel : copy.recordRound} large busy={busy} onPress={recordRound} />
        : !settingLoad && <Button title={copy.recordSet} busy={busy} minimumHeight={56} onPress={recordSet} />}
      {painAction}
    </>;
  } else if (!early && resting && current && workout?.rest_started_at && rest) {
    const clock = formatRestTime(workout.rest_started_at, now);
    actions = simple ? <>
      {simpleProgress}
      <Text style={body}>{current.name_vi}</Text>
      <RestClock time={clock} simple />
      {sets}
      {rest.remaining && <Text style={body}>{rest.remaining}</Text>}
      {rest.action === "resume" ?
        <View accessibilityRole="radiogroup" accessibilityLabel={copy.restChoice} style={styles.row}>
          <WorkoutChoice label={rest.label} checked={!moveOn} large disabled={busy} onPress={() => setMoveOn(false)} />
          <WorkoutChoice label={nextLabel} checked={moveOn} large disabled={busy} onPress={() => setMoveOn(true)} />
        </View> : <Text style={body}>{rest.label}</Text>}
      {earlyControl}
    </> : <>
      <RestClock time={clock} />
      <Text accessibilityRole="header" style={[ui.sessionTitle, ui.center]}>{current.name_vi}</Text>
      <Text style={ui.restTag}>{copy.completedSets.replace("{count}", number.format(setsDone))}</Text>
      {rest.remaining && <Text style={[styles.body, ui.center]}>{rest.remaining}</Text>}
      {nextExercise ? <Text style={[styles.body, ui.center]}>{copy.nextUp.replace("{name}", nextExercise.name_vi)}</Text> : null}
      <View style={ui.actionRow}>
        <Button style={ui.actionColumn} title={t.planEdit.replace} variant="secondary" disabled={busy} onPress={openSwap} />
        {earlyControl}
      </View>
    </>;
    pinnedActions = <>
      <Button title={simple ? copy.guided : rest.label} large={simple} busy={busy} minimumHeight={56}
        onPress={() => advance(simple && moveOn && rest.action === "resume" ? "next" : rest.action)} />
      {!simple && rest.action === "resume" ? <View style={ui.actionRow}>
        <Button style={ui.actionColumn} title={nextLabel} variant="secondary" disabled={busy} onPress={() => advance("next")} />
        <View style={ui.actionColumn}>{painAction}</View>
      </View> : painAction}
    </>;
  } else if (workout && (early || status === "effort")) {
    // nnkienn: kết thúc sớm lưu trực tiếp, kết thúc thường qua bước đánh giá
    const save = () => {
      if (!early && !effort && workout.completed_sets) { setError(copy.chooseEffort); return; }
      void send({ action: early ? "end_early" : "finish", effort });
    };
    actions = <>
      {(early || !!workout.untrained_count) && <Text style={body}>{finishQuestion(workout, copy, number)}</Text>}
      {early && !!workout.completed_sets && <Text style={body}>{copy.keepSets}</Text>}
      {workout.completed_sets ? <>
        {early && <Text style={body}>{copy.effortChoice}</Text>}
        <View accessibilityRole="radiogroup" accessibilityLabel={copy.effortTitle} style={simple ? styles.row : ui.efforts}>
          {efforts.map(level => simple
            ? <WorkoutChoice key={level} label={copy.effortLabels[level - 1]} checked={effort === level} large disabled={busy} onPress={() => setEffort(level)} />
            : <EffortTile key={level} level={level} label={copy.effortLabels[level - 1]} checked={effort === level} disabled={busy} onPress={() => setEffort(level)} />)}
        </View>
      </> : <Text style={body}>{copy.noSets}</Text>}
      <Button title={copy.save} large={simple} busy={busy} onPress={save} />
      {early ? <Button title={t.back} large={simple} variant="secondary" disabled={busy}
        onPress={() => { setEarly(false); setEffort(undefined); setError(""); }} /> : simple && back}
    </>;
  } else if (terminal && summary) {
    actions = <>
      {complete && <DoneBadge total={summary.sets} label={simple ? copy.totalRounds : copy.totalSets} simple={simple} />}
      <Text style={body}>{summary.exercises}</Text>
      {!!summary.highlight && <Text style={body}>{highlightLabel(t, number, workout!.completion!, summary.highlight)}</Text>}
      {workout?.completion?.new_records?.map(record => <Text key={record.exercise_id} style={body}>
        {copy.newBest} {record.name_vi} · {resultLabel(t, number, record)}
      </Text>)}
      {!!summary.garden && <Text style={body}>{summary.garden}</Text>}
      <View style={simple ? styles.row : ui.completionWeek}>
        <Text style={body}>{summary.week}</Text>
        {workout?.completion && <WeekDots done={workout.completion.week_completed} goal={workout.completion.week_planned} />}
        <Text style={body}>{summary.next}</Text>
      </View>
      <Button title={copy.backToday} large={simple} onPress={() => router.dismissTo("/")} />
      {!simple && <>
        <Button title={copy.weekReport} variant="secondary" onPress={() => setReportOpen(true)} />
        {complete && <Text style={styles.body}>{copy.moreActivity}</Text>}
        <FreeActivity onChange={progress.retry} />
      </>}
    </>;
  } else if (terminal) {
    actions = <><Notice text={t.error} alert large={simple} /><Button title={t.retry} large={simple} onPress={load} /></>;
  } else if (status === "ready") {
    actions = <>
      <Button title={simple ? t.start : copy.startTraining} large={simple} disabled={busy} onPress={() => send({ action: "start" })} />
      {back}
    </>;
  } else if (status) {
    actions = <><Text style={body}>{status === "skipped" ? copy.overviewTitles.skipped : status === "rest_day" ? copy.restDay : status === "no_exercises" ? copy.noExercises : copy.noPlan}</Text>{back}</>;
  } else {
    actions = error ? <Button title={t.retry} onPress={load} variant="secondary" /> : <Notice text={t.loading} />;
  }

  const custom = simple === false && !!workout;
  const overview = !pending && custom && !urgent && !painStep && !alternatives
    && (status === "ready" || idle);
  const moving = !early && !urgent && !painStep && !alternatives && (status === "exercise" || status === "rest");
  const restScreen = moving && resting;
  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: !workout });
  }, [navigation, workout]);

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

  if (!stopped && reportOpen && (terminal || idle) && workout && !simple) return <View style={[styles.background, { flex: 1, paddingTop: top }]}>
    <Screen tabbed>
      <Text accessibilityRole="header" style={styles.title}>{t.journal.reports}</Text>
      <Button title={t.back} variant="secondary" onPress={() => setReportOpen(false)} />
      <WeekReport week={progress} />
      {profileId && <WeeklyNutrition key={profileId} profileId={profileId} />}
      {!week && <Button title={copy.wholeWeek} variant="secondary" onPress={() => { setWeek(true); void loadWeek(); }} />}
      {week && (weekError ? <><Notice text={weekError} alert /><Button title={t.retry} variant="secondary" onPress={loadWeek} /></>
        : plan && profileId ? <WeekPlan key={plan.id} plan={plan} profileId={profileId} today={workout.day}
          initialDay={idle && status !== "skipped" ? workout.next?.day ?? workout.day : workout.day}
          onChange={updateWeekPlan} />
        : <Notice text={plan === null ? t.plan.empty : t.loading} />)}
      {week && weekChangeError && <Notice text={weekChangeError} alert />}
    </Screen>
    <FitTabBar active="workout" />
  </View>;

  if (overview && workout) return <WorkoutOverview model={model} workout={workout}
    updateWeekPlan={updateWeekPlan} />;

  if (custom && workout) {
    const centered = early || status === "effort" || terminal;
    return <View style={[styles.background, { flex: 1 }, restScreen && ui.restBackground]}>
      {dialog}
      <ScrollView key={`${early}-${painStep}-${settingLoad}-${stopped}`} keyboardShouldPersistTaps="handled"
        contentContainerStyle={[ui.sessionPage,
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
          {notice && !stopped ? <Notice text={notice} /> : null}
          {actions}
        </View>
        {!restScreen && !stopped && <Text style={styles.muted}>{t.medicalNote}</Text>}
      </ScrollView>
      {dock}
      {!restScreen && !stopped && <FitTabBar active="workout" />}
    </View>;
  }

  return <View style={[styles.background, { flex: 1, paddingTop: workout ? top : 0 }, restScreen && ui.restBackground]}>
    {dialog}
    <Screen key={`${early}-${painStep}-${stopped}`} tabbed={simple === false} style={restScreen ? { backgroundColor: "transparent" } : undefined}><View style={restScreen ? ui.restSession : styles.panel}>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      {error ? <Notice text={error} alert large={simple} /> : null}
      {notice && !stopped ? <Notice text={notice} large={simple} /> : null}
      {actions}
    </View></Screen>
    {dock}
    {simple === false && <FitTabBar active="workout" />}
  </View>;
}
