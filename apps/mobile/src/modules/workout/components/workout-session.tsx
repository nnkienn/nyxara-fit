import { router } from "expo-router";
import { impactAsync,ImpactFeedbackStyle } from "expo-haptics";
import { useLayoutEffect,type ReactNode } from "react";
import { Linking, ScrollView, View } from "react-native";
import { Text } from "@/components/ui/typography";
import { formatRestTime, type components } from "@nyxara-fit/shared";
import { FitTabBar } from "@/components/navigation/fit-tab-bar";
import { LanguageSwitch } from "@/components/localization/language";
import { ButtonSurface,Button,Icon,Notice,Screen } from "@/components/ui/primitives";
import { ChangeOptions } from "../components/change-options";
import { WeekPlan } from "../components/week-plan";
import { WeekDots,WeekReport } from "../components/week-progress";
import { WeeklyNutrition } from "@/modules/journal/components/weekly-nutrition";

import type { Command, Pain, useWorkout } from "../hooks/use-workout";
import { TrackStep,SetTracker,RestClock,EffortTile,DoneBadge,WorkoutChoice } from "./workout-controls";

import { WorkoutOverview } from "./workout-overview";

const efforts = [1, 2, 3] as const;

// nnkienn: ghép giao diện tổng quan và các bước trong buổi tập
export function WorkoutSession({ model }: { model: ReturnType<typeof useWorkout> }) {
  const {
    simple, styles, workout, locale, copy, t, urgent, painStep, alternatives, chooseAfterRest, askConfirmation,
    send, setPainStep, busy, error, notice, setError, setUrgent, pain, setPain, resting, now, setAlternatives,
    steps, ui, openSwap, afterRestAction, setAfterRestAction, setChooseAfterRest, effort, setEffort, progress,
    weeklyGoal, setReportOpen, load, navigation, plan, setPlan, setWeekChangeError, left, right, bottom, reportOpen,
    complete, top, week, setWeek, loadWeek, weekError, profileId, weekChangeError, theme, dialog, fontScale,
  } = model;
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
      {profileId && <WeeklyNutrition key={profileId} profileId={profileId} />}
      {!week && <Button title={copy.wholeWeek} variant="secondary" onPress={() => { setWeek(true); void loadWeek(); }} />}
      {week && (weekError ? <><Notice text={weekError} alert /><Button title={t.retry} variant="secondary" onPress={loadWeek} /></>
        : plan && profileId ? <WeekPlan plan={plan} profileId={profileId} onChange={updateWeekPlan} />
        : <Notice text={plan === null ? t.plan.empty : t.loading} />)}
      {week && weekChangeError && <Notice text={weekChangeError} alert />}
    </Screen>
    <FitTabBar active="workout" />
  </View>;

  if (overview && workout) return <WorkoutOverview model={model} workout={workout} title={title}
    actions={actions} dose={dose} updateWeekPlan={updateWeekPlan} />;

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
