import { LanguageSwitch,useLanguage } from "@/components/localization/language";
import { randomUUID } from "expo-crypto";
import { impactAsync,ImpactFeedbackStyle } from "expo-haptics";
import { router,useFocusEffect,useLocalSearchParams,useNavigation } from "expo-router";
import { useCallback,useEffect,useLayoutEffect,useRef,useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/ui/typography";
import { apiData,FitApiError,waterProgressData,type TodayMeals,type components } from "@nyxara-fit/shared";
import { useFitAppearance,useThemeStyle } from "@/components/ui/appearance";
import { apiUrl,nativeApi,nativeError,storedSession } from "@/client/api";
import { logout } from "@/modules/auth/services/auth";
import { refreshReminders } from "@/modules/notifications/services/sync";
import { useLocalLock } from "@/modules/auth/components/local-lock";
import { ButtonSurface,useFitStyles } from "@/components/ui/primitives";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { parseStringParam } from "@/components/navigation/route-param";

import { readOfflineProfile, saveOfflineProfile } from "@/modules/journal/services/offline-store";
import { useNutritionQueue } from "@/modules/journal/hooks/use-nutrition-queue";
import { useWorkoutWeek } from "@/modules/workout/components/week-progress";

import { createOverviewStyles,createSettingsStyles } from "../components/home-styles";
import { useHabitTree } from "../components/habit-tree";

type Mode = components["schemas"]["ProfileResponse"]["ui_mode"];
type Status = components["schemas"]["HealthStatus"];
export type Plan = components["schemas"]["Plan"];
type Overview = {
  profile: string;
  workout?: components["schemas"]["TodayWorkout"];
  meals?: TodayMeals;
  water?: components["schemas"]["WaterDay"];
  brief?: components["schemas"]["TodayBrief"];
  errors: string[];
};

// nnkienn: mở phiên native rồi hiển thị tuần và bài tập từ API chung
export function useHome(training: boolean) {
  const overviewStyles = useThemeStyle(createOverviewStyles);
  const settingsStyles = useThemeStyle(createSettingsStyles);
  const styles = useFitStyles();
  const { theme, dark } = useFitAppearance();
  const { t, easy, locale, changeLanguage } = useLanguage();
  const { top } = useSafeAreaInsets();
  const lock = useLocalLock();
  const navigation = useNavigation();
  const settingsShortcut = parseStringParam(useLocalSearchParams().view, ["settings"]);
  const [mode, setMode] = useState<Mode>("standard");
  const [askConfirmation, dialog] = useConfirmDialog();
  const [view, setView] = useState<"home" | "settings" | "general" | "account" | "device" | "report" | "recap" | "data" | "withdraw" | "memory" | "goal">("home");
  const [id, setId] = useState<string>();
  const [status, setStatus] = useState<Status>();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [planReadFailed, setPlanReadFailed] = useState(false);
  const [creating, setCreating] = useState(false);
  const [planReady, setPlanReady] = useState(false);
  const [verify, setVerify] = useState(false);
  const [edit, setEdit] = useState<"profile" | "screening">();
  const creatingRef = useRef(false);
  const savingGoal = useRef(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [managed, setManaged] = useState(false);
  const [overview, setOverview] = useState<Overview>();
  const [refreshing, setRefreshing] = useState(false);
  const [waterSaving, setWaterSaving] = useState(false);
  const [waterError, setWaterError] = useState("");
  const pendingGlass = useRef<{ id: string; day: string; profile: string }>(undefined);
  const writingGlass = useRef(false);
  const { online, clearProfile } = useNutritionQueue();
  const [offlineHome, setOfflineHome] = useState(false);
  // nnkienn: vườn nhỏ — tải lại cây mỗi lần Tổng quan tải lại hoặc ghi nước
  const habit = useHabitTree(overview);
  const choosingGoal = !training && status?.choose_starting_goal === true;
  const overviewReady = !training && status?.stage === "ready" && !choosingGoal;
  const week = useWorkoutWeek(overviewReady ? id : undefined, plan?.revision);
  useEffect(() => {
    if (!settingsShortcut || !id || !status) return;
    setView("settings");
    router.setParams({ view: undefined });
  }, [id, settingsShortcut, status]);
  const offlineWorkoutOwner = !online && training && plan ? id : undefined;

  // nnkienn: đọc phiên và bước hiện tại của hồ sơ từ backend
  const load = useCallback(async (afterSave?: "saved") => {
    setError("");
    setBusy(true);
    setOfflineHome(false);
    try {
      const session = await storedSession();
      if (!session) {
        setId(undefined); setStatus(undefined); setPlan(null);
        return;
      }
      if (!online) {
        if (session.profile_id === offlineWorkoutOwner) return;
        const cached = await readOfflineProfile(session.profile_id);
        if (cached) {
          setMode(cached.ui_mode);
          setOfflineHome(true);
          return;
        }
      }
      setManaged(session.managed_profile === true);
      const me = apiData(await nativeApi.GET("/profiles/me"));
      const params = { path: { profile_id: me.id } };
      const health = apiData(await nativeApi.GET("/profiles/{profile_id}/health", { params }));
      let current = null;
      let failed = false;
      if (health.stage === "ready" && health.plan_status === "ready" &&
        (training || !health.choose_starting_goal)) {
        try {
          current = apiData(await nativeApi.GET("/plans/{profile_id}", { params }));
        } catch (failure) {
          if (failure instanceof FitApiError && failure.status === 401) throw failure;
          failed = true;
          setError(nativeError(failure, { error: t.setup.loadError, sessionExpired: t.sessionExpired }));
        }
      }
      setId(me.id);
      setMode(me.ui_mode);
      setStatus(health);
      setPlan(current);
      setPlanReadFailed(failed);
      if (health.stage === "ready" && health.health?.timezone) {
        try {
          await saveOfflineProfile(me.id, { ui_mode: me.ui_mode, timezone: health.health.timezone });
        } catch {
          setError(t.error);
        }
      }
      if (afterSave === "saved") {
        setEdit(undefined);
        setVerify(false);
      }
    } catch (failure) {
      if (failure instanceof FitApiError && failure.status === 401) {
        setId(undefined); setStatus(undefined); setPlan(null);
      }
      setError(nativeError(failure, t));
    } finally {
      setBusy(false);
    }
  }, [online, offlineWorkoutOwner, t, training]);

  // nnkienn: dọn dữ liệu máy sau khi API đã xoá, kể cả khi chưa tải lại được hồ sơ
  async function finishWithdrawal(profile: string) {
    setOverview(undefined);
    setStatus(undefined);
    setPlan(null);
    setPlanReady(false);
    setView("home");
    setBusy(true);
    try {
      await clearProfile(profile);
      await load("saved");
    } catch (failure) {
      setError(nativeError(failure, t));
      setBusy(false);
    }
  }

  // nnkienn: chỉ đóng bước đang sửa khi vừa lưu thành công
  async function finishSetup() {
    await load("saved");
  }

  // nnkienn: mở lối ghi bữa hoặc xin lộ trình sau khi lưu trên backend
  async function saveStartingGoal(goal: components["schemas"]["StartingGoalInput"]["goal"]) {
    if (!id || busy || savingGoal.current) return;
    savingGoal.current = true;
    setBusy(true);
    setError("");
    try {
      const saved = apiData(await nativeApi.PUT("/profiles/{profile_id}/starting-goal", {
        params: { path: { profile_id: id } },
        body: { goal },
      }));
      setStatus(current => current && { ...current, starting_goal: saved.goal, choose_starting_goal: false });
      if (view === "goal") setView("settings");
      else if (saved.destination === "meal_entry") router.navigate({ pathname: "/journal", params: { entry: "meal" } });
      else router.navigate("/workout");
    } catch (failure) {
      setError(nativeError(failure, t));
    } finally {
      savingGoal.current = false;
      setBusy(false);
    }
  }

  // nnkienn: tích một ly trên Tổng quan và dùng lại mã nếu lần ghi chưa được xác nhận
  async function logGlass() {
    const water = overview?.profile === id ? overview?.water : undefined;
    if (!id || !water || writingGlass.current) return;
    writingGlass.current = true;
    setWaterError("");
    setWaterSaving(true);
    try {
      const entry = pendingGlass.current?.profile === id ? pendingGlass.current
        : { id: randomUUID(), day: water.day, profile: id };
      pendingGlass.current = entry;
      apiData(await nativeApi.PUT("/water-logs/{entry_id}", {
        params: { path: { entry_id: entry.id } }, body: { day: entry.day, amount_ml: water.glass_ml },
      }));
      void impactAsync(ImpactFeedbackStyle.Light);
      const result = await nativeApi.GET("/water-logs", { params: { query: { limit: 1 } } });
      const updated = waterProgressData(result, t.dashboard.waterProgressError);
      pendingGlass.current = undefined;
      setOverview(current => current?.profile === id ? { ...current, water: updated } : current);
      refreshReminders();
    } catch (failure) {
      setWaterError(nativeError(failure, t));
    } finally {
      writingGlass.current = false;
      setWaterSaving(false);
    }
  }

  useFocusEffect(useCallback(() => {
    if (apiUrl && !creatingRef.current) void load();
    else if (!apiUrl) setBusy(false);
  }, [load]));

  // nnkienn: dùng cùng luồng tải khi quay lại màn hình và kéo để làm mới
  const loadOverview = useCallback((signal?: AbortSignal) => {
    if (!id || !overviewReady || view !== "home") return;
    const standard = mode === "standard";
    return Promise.allSettled([
      nativeApi.GET("/workouts/today", { params: { query: { preview: standard } }, signal }).then(apiData),
      standard ? nativeApi.GET("/meals/today", { params: { query: { limit: 1 } }, signal }).then(apiData) : undefined,
      nativeApi.GET("/water-logs", { params: { query: { limit: 1 } }, signal })
        .then(result => waterProgressData(result, t.dashboard.waterProgressError)),
      standard ? nativeApi.GET("/profiles/me/today", { signal }).then(apiData) : undefined,
    ]).then(([workout, meals, water, brief]) => {
      if (signal?.aborted) return;
      const errors: string[] = [];
      if (workout.status === "rejected") errors.push(t.dashboard.workoutLoadError);
      if (meals.status === "rejected") errors.push(t.setup.targetError);
      if (water.status === "rejected") errors.push(nativeError(water.reason, {
        sessionExpired: t.sessionExpired, error: t.dashboard.waterLoadError,
      }));
      if (brief.status === "rejected") errors.push(nativeError(brief.reason, t));
      setOverview({
        profile: id, errors,
        workout: workout.status === "fulfilled" ? workout.value : undefined,
        meals: meals.status === "fulfilled" ? meals.value : undefined,
        water: water.status === "fulfilled" ? water.value : undefined,
        brief: brief.status === "fulfilled" ? brief.value : undefined,
      });
    });
  }, [id, mode, overviewReady, plan?.id, plan?.revision, t, view]);

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    void loadOverview(controller.signal);
    return () => controller.abort();
  }, [loadOverview]));

  // nnkienn: giữ thẻ dữ liệu trên màn hình khi làm mới thủ công
  async function refreshOverview() {
    if (refreshing || waterSaving) return;
    setRefreshing(true);
    week.retry();
    try { await loadOverview(); } finally { setRefreshing(false); }
  }

  const dashboard = view === "home" && overviewReady && !edit && !verify;
  const inSession = training && !!plan && !creating && !planReady && !edit;
  useLayoutEffect(() => {
    if (inSession) return;
    const parent = view === "withdraw" ? "data" : view === "data" || view === "memory" || view === "goal" || view === "general" ? "settings"
      : view === "device" && mode === "simple" ? "account" : view === "account" || view === "device" ? "settings" : "home";
    navigation.setOptions({
      title: training ? t.workout.title : view === "report" || view === "recap" ? t.journal.progress : view === "home" ? t.brand : easy.settings,
      headerShown: !dashboard,
      headerStyle: { backgroundColor: theme.surface },
      headerTintColor: theme.text,
      statusBarStyle: dark ? "light" : "dark",
      headerRight: id && mode === "simple" ? () => null : LanguageSwitch,
      headerLeft: training || view !== "home" || edit || verify
        ? () => <ButtonSurface accessibilityLabel={easy.back} onPress={() => {
            if (edit) setEdit(undefined);
            else if (verify) setVerify(false);
            else if (training) router.dismissTo("/");
            else setView(parent);
            setError("");
          }}
            style={{ minHeight: mode === "simple" ? theme.buttonLargeHeight : theme.buttonIconSize, justifyContent: "center" }}>
            <Text style={mode === "simple" ? styles.simpleBody : styles.link}>{easy.back}</Text>
          </ButtonSurface>
        : undefined,
    });
  }, [navigation, view, mode, edit, verify, dashboard, training, inSession, id, easy, t, styles, theme, dark]);

  // nnkienn: thoát phiên và dọn dữ liệu đang hiển thị
  async function signOut() {
    setBusy(true);
    setError("");
    try {
      await logout();
      setId(undefined); setStatus(undefined); setPlan(null);
      setPlanReady(false);
      setVerify(false); setEdit(undefined);
      setView("home");
    } catch (failure) {
      setError(nativeError(failure, t));
    } finally {
      setBusy(false);
    }
  }

  // nnkienn: tạo kế hoạch bằng cùng điểm vào dùng trên web
  async function generate(profileId: string) {
    if (creatingRef.current) return;
    creatingRef.current = true;
    setCreating(true);
    setError("");
    try {
      setPlan(apiData(await nativeApi.POST("/plans/{profile_id}", {
        params: { path: { profile_id: profileId } },
      })));
      setPlanReady(true);
    } catch (failure) {
      setError(nativeError(failure, { error: t.setup.createError, sessionExpired: t.sessionExpired }));
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  }

  // nnkienn: xác nhận lựa chọn và lưu cách hiển thị chung với web
  async function changeMode(profileId: string) {
    const next = mode === "simple" ? "standard" : "simple";
    const result = await askConfirmation({
      title: t.entry.confirmMode, detail: t.entry[next], cancelLabel: t.security.cancel,
      actionLabel: t.entry.changeMode, large: mode === "simple",
    });
    if (result !== "confirmed") return;
    setBusy(true);
    setError("");
    try {
      const me = apiData(await nativeApi.PATCH("/profiles/{profile_id}", {
        params: { path: { profile_id: profileId } },
        body: { ui_mode: next },
      }));
      setMode(me.ui_mode);
    } catch (failure) {
      setError(nativeError(failure, t));
    } finally {
      setBusy(false);
    }
  }

  // nnkienn: xác nhận đăng xuất trước khi thu hồi phiên trên thiết bị
  async function confirmSignOut() {
    const result = await askConfirmation({
      title: t.settings.confirmLogout, cancelLabel: t.security.cancel,
      actionLabel: t.logout, destructive: true, large: mode === "simple",
    });
    if (result === "confirmed") await signOut();
  }



  return {
    offlineHome,
    t, id, status, busy, error, load, mode, view, styles, week, plan, edit, verify, finishSetup, setVerify, setEdit,
    planReadFailed, creating, planReady, setPlanReady, generate, easy, dialog, settingsStyles,
    changeMode, setView, finishWithdrawal, confirmSignOut, lock, setError, managed, locale, askConfirmation, changeLanguage,
    overviewStyles, overview, habit, refreshOverview, refreshing, top, theme,
    waterError, waterSaving, logGlass, choosingGoal, saveStartingGoal,
  };
}
