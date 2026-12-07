import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Linking, View } from "react-native";
import { Text } from "@/components/ui/typography";
import { apiData, FitApiError, formatRestTime, previewWorkoutSwap, type components } from "@nyxara-fit/shared";
import { useFitAppearance } from "@/components/ui/appearance";
import { nativeApi, nativeError } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { ButtonSurface, Button, Notice, Screen, useFitStyles } from "@/components/ui/primitives";
import { ChangeOptions } from "../components/change-options";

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
  const { t } = useLanguage();
  const copy = t.workout;
  const [workout, setWorkout] = useState<Workout>();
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
        nativeApi.GET("/profiles/me"), nativeApi.GET("/workouts/today"),
      ]);
      setSimple(apiData(profile).ui_mode === "simple");
      setWorkout(apiData(today));
      setAlternatives(undefined);
    } catch (failure) {
      if (failure instanceof FitApiError && failure.status === 401) router.replace("/");
      setError(nativeError(failure, t));
    }
  }, [t]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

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
  const back = <Button title={copy.back} large={simple} variant="secondary" onPress={() => router.dismissTo("/")} />;
  const title = urgent || status === "stopped" ? copy.stopped
    : painStep === "screen" ? copy.safetyQuestion : painStep === "location" ? copy.painPrompt
    : alternatives ? t.planEdit.replace
    : status === "rest" ? copy.rest : status === "exercise" && current ? current.name_vi
    : status === "effort" ? copy.effortTitle : status === "complete" ? copy.done : copy.title;
  const progress = <Text style={body}>{copy.exercise} {workout?.exercise_number} {copy.of} {workout?.exercise_count}</Text>;
  const sets = <Text style={body}>{simple ? copy.roundCount : copy.setCount} {current?.sets_completed ?? 0}</Text>;
  const nextLabel = workout?.exercise_number === workout?.exercise_count ? copy.endExercises : copy.next;
  const swapButton = !simple && <Button title={t.planEdit.replace} variant="secondary" disabled={busy} onPress={openSwap} />;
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
    actions = <>
      {progress}
      <Text style={body}>{current.explanation}</Text>
      {simple && steps?.map((step, index) => <Text style={body} key={index}>{index + 1}. {step}</Text>)}
      {sets}
      <Button title={simple ? copy.recordRound : copy.recordSet} large={simple} disabled={busy}
        onPress={() => send({ action: "record_set" })} />
      <Button title={copy.pain} large={simple} variant="secondary" disabled={busy} onPress={() => setPainStep("screen")} />
      {swapButton}
      {!simple && <>
        <Button title={nextLabel} variant="secondary" disabled={busy} onPress={() => send({ action: "next" })} />
        <Button title={t.exercise} variant="secondary" onPress={() => router.push({
          pathname: "/exercise/[exerciseId]", params: { exerciseId: current.exercise_id },
        })} />
      </>}
    </>;
  } else if (status === "rest" && current && workout?.rest_started_at) {
    actions = <>
      {progress}
      <Text style={body}>{current.name_vi}</Text>
      <Text style={[styles.title, { fontVariant: ["tabular-nums"], fontSize: 48 }]}>{formatRestTime(workout.rest_started_at, now)}</Text>
      {sets}
      <Button title={copy.resume} large={simple} disabled={busy} onPress={() => send({ action: "resume" })} />
      <Button title={nextLabel} large={simple} variant="secondary" disabled={busy} onPress={() => send({ action: "next" })} />
      {swapButton}
    </>;
  } else if (status === "effort") {
    actions = <>
      {workout?.completed_sets ? <View accessibilityRole="radiogroup" accessibilityLabel={copy.effortTitle} style={styles.row}>
        {efforts.map((level) => <WorkoutChoice key={level} label={copy.effortLabels[level - 1]}
          checked={effort === level} large={simple} disabled={busy} onPress={() => setEffort(level)} />)}
      </View> : <Text style={body}>{copy.noSets}</Text>}
      <Button title={copy.save} large={simple} disabled={busy} onPress={() => {
        if (!effort && workout?.completed_sets) { setError(copy.chooseEffort); return; }
        void send({ action: "finish", effort });
      }} />
    </>;
  } else if (status === "complete") {
    actions = <><Text style={body}>{simple ? copy.totalRounds : copy.totalSets} {workout?.completed_sets ?? 0}</Text>{back}</>;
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

  return <Screen><View style={styles.panel}>
    <Text accessibilityRole="header" style={styles.title}>{title}</Text>
    {error ? <Notice text={error} alert large={simple} /> : null}
    {notice ? <Notice text={notice} large={simple} /> : null}
    {actions}
  </View></Screen>;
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
