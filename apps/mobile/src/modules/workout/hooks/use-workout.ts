import { refreshReminders } from "@/modules/notifications/services/sync";
import { randomUUID } from "expo-crypto";
import { mobileSets, usePendingSets } from "./use-pending-sets";
import { router,useFocusEffect,useLocalSearchParams,useNavigation } from "expo-router";
import { useCallback,useEffect,useRef,useState } from "react";
import { useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { apiData, FitApiError, previewWorkoutSwap, queuedKeys, sendSet, type components, type WorkoutCommand } from "@nyxara-fit/shared";
import { useFitAppearance,useThemeStyle } from "@/components/ui/appearance";
import { nativeApi,nativeApiForProfile,nativeError } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { parseStringParam } from "@/components/navigation/route-param";
import { useFitStyles } from "@/components/ui/primitives";
import { useWorkoutWeek } from "../components/week-progress";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";

import { createUi } from "../components/workout-styles";

type Workout = components["schemas"]["TodayWorkout"];

type Effort = NonNullable<components["schemas"]["FinishWorkoutInput"]["effort"]>;
export type Pain = components["schemas"]["WorkoutPainInput"]["pain"];
type WorkoutVersion = Pick<Workout, "plan_id" | "day" | "revision">;

// nnkienn: ứng dụng khôi phục đúng buổi, hiệp và thời điểm nghỉ đã lưu
export function useWorkout() {
  const styles = useFitStyles();
  const ui = useThemeStyle(createUi);
  const { theme } = useFitAppearance();
  const { t, easy, locale } = useLanguage();
  const { top, bottom, left, right } = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const navigation = useNavigation();
  const weekShortcut = parseStringParam(useLocalSearchParams().view, ["week"]);
  const copy = t.workout;
  const [workout, setWorkout] = useState<Workout>();
  const [profileId, setProfileId] = useState<string>();
  const [week, setWeek] = useState(false);
  const [plan, setPlan] = useState<components["schemas"]["Plan"] | null>();
  const [weekError, setWeekError] = useState("");
  const [weekChangeError, setWeekChangeError] = useState("");
  const [simple, setSimple] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [painStep, setPainStep] = useState<"screen" | "location">();
  const [pain, setPain] = useState<Pain>();
  const [effort, setEffort] = useState<Effort>();
  const [urgent, setUrgent] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [alternatives, setAlternatives] = useState<components["schemas"]["ExerciseAlternatives"]>();
  const [askConfirmation, dialog] = useConfirmDialog();
  const sending = useRef(false);
  const complete = workout?.status === "complete";
  const status = workout?.status;
  const terminal = complete || status === "ended";
  const idle = status === "skipped" || status === "rest_day" || status === "no_exercises" || status === "no_plan";
  const progress = useWorkoutWeek(!simple && week ? profileId : undefined, workout?.revision, workout?.day);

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
      setEffort(undefined);
    } catch (failure) {
      if (failure instanceof FitApiError && failure.status === 401) router.replace("/");
      setError(nativeError(failure, t));
    }
  }, [t]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  const { pending, setPending } = usePendingSets(profileId, load,
    useCallback((failure: unknown) => setError(nativeError(failure, t)), [t]));

  // nnkienn: chỉ bỏ lượt xung đột khi người tập đã đồng ý
  async function discardConflict() {
    if (!profileId) return;
    const [key] = queuedKeys(mobileSets, profileId);
    if (!key) return;
    if (await askConfirmation({ title: copy.syncConflict, actionLabel: copy.discardSet,
      cancelLabel: t.back, destructive: true, large: simple }) !== "confirmed") return;
    mobileSets.remove(key);
    setPending(undefined);
    await load();
  }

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
  useEffect(() => {
    if (!resting) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [resting]);

  // nnkienn: đọc thẳng các bước hướng dẫn từ TodayWorkout.exercise mà không gọi thêm GET /exercises/{id}
  const steps = workout?.exercise
    ? (locale === "en" && workout.exercise.steps_en?.length ? workout.exercise.steps_en : workout.exercise.steps)
    : undefined;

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
  async function send(command: WorkoutCommand, version: WorkoutVersion | undefined = workout) {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (!version?.plan_id || !profileId) return;
      const body = { ...command, plan_id: version.plan_id, day: version.day, revision: version.revision ?? 0 };
      const next = body.action === "record_set"
        ? await sendSet(nativeApiForProfile(profileId), mobileSets, profileId, body, randomUUID())
        : apiData(await nativeApi.POST("/workouts/today/actions", {
          params: { query: { preview: !simple } }, body,
        }));
      if (!next) { setPending("waiting"); return; }
      if (body.action === "start") refreshReminders(true);
      setWorkout(next);
      setAlternatives(undefined);
      setEffort(undefined);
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

  // nnkienn: mở lại buổi tập trong ngày khi người tập xác nhận đã bấm nhầm báo đau
  async function clearStop() {
    if (sending.current) return;
    if (await askConfirmation({
      title: copy.clearStopTitle, detail: copy.clearStopDetail,
      actionLabel: copy.clearStopConfirm, cancelLabel: t.back, large: simple,
    }) !== "confirmed") return;
    if (status !== "stopped") {
      setUrgent(false);
      setError("");
      setNotice("");
      return;
    }
    sending.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const next = apiData(await nativeApi.POST("/workouts/today/clear-stop", {
        params: { query: { preview: !simple } }, body: { confirmed_no_symptoms: true },
      }));
      setUrgent(false);
      setWorkout(next);
      setPainStep(undefined);
      setPain(undefined);
    } catch (failure) {
      setError(failure instanceof FitApiError ? nativeError(failure, t) : copy.retrySave);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  // nnkienn: mở lại buổi tập đã kết thúc trong ngày, giữ nguyên các hiệp đã ghi
  async function reopenWorkout() {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const next = apiData(await nativeApi.POST("/workouts/today/reopen", {
        params: { query: { preview: !simple } },
      }));
      setWorkout(next);
      setAlternatives(undefined);
      setEffort(undefined);
      setPainStep(undefined);
      setPain(undefined);
    } catch (failure) {
      setError(failure instanceof FitApiError ? nativeError(failure, t) : copy.retrySave);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return {
    simple, styles, workout, locale, copy, t, easy, urgent, pending, discardConflict, painStep, alternatives, askConfirmation,
    send, clearStop, reopenWorkout, setPainStep, busy, error, notice, setError, setUrgent, pain, setPain, resting, now, setAlternatives,
    steps, ui, openSwap, effort, setEffort, progress,
    load, navigation, plan, setPlan, setWeekChangeError, left, right, bottom,
    overviewTitle: idle ? copy.overviewTitles[status] : copy.stopped,
    complete, terminal, idle, top, week, setWeek, loadWeek, weekError, profileId, weekChangeError, theme, dialog, fontScale,
  };
}
