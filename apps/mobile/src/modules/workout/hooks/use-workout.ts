import { router,useFocusEffect,useLocalSearchParams,useNavigation } from "expo-router";
import { useCallback,useEffect,useRef,useState } from "react";
import { BackHandler,useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { apiData,FitApiError,previewWorkoutSwap, savePlanChange,type components } from "@nyxara-fit/shared";
import { useFitAppearance,useThemeStyle } from "@/components/ui/appearance";
import { nativeApi,nativeError } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { parseStringParam } from "@/components/navigation/route-param";
import { useFitStyles } from "@/components/ui/primitives";
import { useWorkoutWeek } from "../components/week-progress";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";

import { createUi } from "../components/workout-styles";

type Workout = components["schemas"]["TodayWorkout"];
type Step = Pick<components["schemas"]["WorkoutStepInput"], "action" | "reps" | "weight_kg">;
export type Effort = NonNullable<components["schemas"]["FinishWorkoutInput"]["effort"]>;
export type Pain = components["schemas"]["WorkoutPainInput"]["pain"];
export type Command = Step | { action: "finish"; effort?: Effort } | { action: "report_pain"; pain: Pain }
  | Pick<components["schemas"]["WorkoutSwapInput"], "action" | "exercise_id">;
type WorkoutVersion = Pick<Workout, "plan_id" | "day" | "revision">;

// nnkienn: ứng dụng khôi phục đúng buổi, hiệp và thời điểm nghỉ đã lưu
export function useWorkout() {
  const styles = useFitStyles();
  const ui = useThemeStyle(createUi);
  const { theme } = useFitAppearance();
  const { t, locale } = useLanguage();
  const { top, bottom, left, right } = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const navigation = useNavigation();
  const weekShortcut = parseStringParam(useLocalSearchParams().view, ["week"]);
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
  const status = workout?.status;
  const idle = status === "skipped" || status === "ended" || status === "rest_day" || status === "no_exercises" || status === "no_plan";
  const showProgress = complete || (idle && (reportOpen || (!week && !weekShortcut)));
  const progressProfile = !simple && showProgress ? profileId : undefined;
  const progress = useWorkoutWeek(progressProfile, workout?.revision, workout?.day);

  // nnkienn: tải mục tiêu tuần cho tổng quan và màn đã hoàn tất
  useEffect(() => {
    if (!progressProfile) return;
    const controller = new AbortController();
    const { signal } = controller;
    setWeeklyGoal(undefined);
    void nativeApi.GET("/profiles/{profile_id}/health", { params: { path: { profile_id: progressProfile } }, signal })
      .then(apiData).then(result => { if (!signal.aborted) setWeeklyGoal(result.health?.sessions_per_week ?? null); })
      .catch(() => { if (!signal.aborted) setWeeklyGoal(null); });
    return () => controller.abort();
  }, [progressProfile]);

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
  const loadWeek = useCallback(async () => {
    if (!profileId) return;
    setWeekError("");
    setWeekChangeError("");
    try {
      setPlan(apiData(await nativeApi.GET("/plans/{profile_id}", { params: { path: { profile_id: profileId } } })));
    } catch (failure) {
      setWeekError(nativeError(failure, { error: t.setup.loadError, sessionExpired: t.sessionExpired }));
    }
  }, [profileId, t.setup.loadError, t.sessionExpired]);

  // nnkienn: mở Cả tuần theo tham số một lần khi đã có hồ sơ
  useFocusEffect(useCallback(() => {
    if (!weekShortcut || !profileId || simple === undefined) return;
    if (!simple) {
      setWeek(true);
      void loadWeek();
    }
    router.setParams({ view: undefined });
  }, [loadWeek, profileId, simple, weekShortcut]));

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
  async function send(command: Command | "pullForward", version: WorkoutVersion | undefined = workout) {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (command === "pullForward") {
        if (!profileId || !workout?.pull_forward_session_id) return;
        setPlan(await savePlanChange(nativeApi, {
          path: { profile_id: profileId, session_id: workout.pull_forward_session_id },
          revision: workout.revision ?? 0,
        }, workout.day));
        await load();
        return;
      }
      if (!version?.plan_id) return;
      const next = apiData(await nativeApi.POST("/workouts/today/actions", {
        params: { query: { preview: simple === false } },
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

  return {
    simple, styles, workout, locale, copy, t, urgent, painStep, alternatives, chooseAfterRest, askConfirmation,
    send, setPainStep, busy, error, notice, setError, setUrgent, pain, setPain, resting, now, setAlternatives,
    steps, ui, openSwap, afterRestAction, setAfterRestAction, setChooseAfterRest, effort, setEffort, progress,
    weeklyGoal, setReportOpen, load, navigation, plan, setPlan, setWeekChangeError, left, right, bottom, reportOpen,
    complete, idle, top, week, setWeek, loadWeek, weekError, profileId, weekChangeError, theme, dialog, fontScale,
  };
}
