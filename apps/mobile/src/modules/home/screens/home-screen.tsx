import { LanguageSwitch, useLanguage } from "@/components/localization/language";
import { randomUUID } from "expo-crypto";
import { impactAsync, ImpactFeedbackStyle } from "expo-haptics";
import { router, useFocusEffect, useLocalSearchParams, useNavigation } from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentRef } from "react";
import { View, RefreshControl, ScrollView, StyleSheet, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useReduceMotion } from "@/components/a11y/system";
import { Text } from "@/components/ui/typography";
import { apiData, FitApiError, formatPlanDate, languageNames, type FitTheme, todayAction, waterProgressData, type components } from "@nyxara-fit/shared";
import { useFitAppearance, useThemeStyle } from "@/components/ui/appearance";
import { apiUrl, nativeApi, nativeError, storedSession } from "@/client/api";
import { logout } from "@/modules/auth/services/auth";
import { useLocalLock } from "@/modules/auth/components/local-lock";
import { SignInForm } from "@/modules/auth/components/sign-in-form";
import { CoachConsent, CoachHeader, CoachProfile, CoachScreening, PlanBuildStatus, PlanReview } from "@/modules/health/components/coach-setup";
import { WeekPlan } from "@/modules/workout/components/week-plan";
import { ButtonSurface, Button, dawnGradient, Icon, Notice, Screen, useFitStyles } from "@/components/ui/primitives";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { AppearanceSettings } from "@/components/ui/appearance-settings";
import { FitTabBar } from "@/components/navigation/fit-tab-bar";
import { FitTopBar } from "@/components/navigation/fit-top-bar";
import { parseStringParam } from "@/components/navigation/route-param";
import { FitMascotIdle } from "@/modules/health/components/fit-mascot-activity";
import { NutritionSummary, NutritionSkeleton } from "@/modules/journal/components/nutrition-summary";

import { useWorkoutWeek, WeekDots, WeekReport } from "@/modules/workout/components/week-progress";

type Mode = components["schemas"]["ProfileResponse"]["ui_mode"];
type Status = components["schemas"]["HealthStatus"];
type Plan = components["schemas"]["Plan"];
type Overview = {
  profile: string;
  workout?: components["schemas"]["TodayWorkout"];
  meals?: components["schemas"]["DailyMeals"];
  water?: components["schemas"]["WaterDay"];
  weight?: components["schemas"]["WeighIn"] | null;
  errors: string[];
};

// nnkienn: dải Bình minh, thẻ buổi tập và các ô nước, tiến độ
const createOverviewStyles = (theme: FitTheme) => StyleSheet.create({
  band: { ...dawnGradient(theme), marginHorizontal: -12, marginTop: -12,
    borderBottomLeftRadius: 34, borderBottomRightRadius: 34, padding: 12, paddingBottom: 16, gap: 10 },
  greeting: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", gap: 8 },
  greetingText: { flex: 1, gap: 3 },
  session: { padding: 12, gap: 8, borderRadius: 22 },
  tagRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tag: { alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 4, borderRadius: theme.buttonRadius,
    overflow: "hidden", color: theme.accentText, backgroundColor: theme.accent, fontWeight: "600", fontSize: 13 },
  skyTag: { backgroundColor: theme.waterSurface, color: theme.waterStrong },
  weekTag: { backgroundColor: theme.surface },
  exerciseRow: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 28 },
  exerciseNumber: { minWidth: 26, textAlign: "center", paddingHorizontal: 4 },
  exerciseName: { flex: 1, fontSize: 14, fontWeight: "600" },
  skeleton: { minHeight: 64, borderRadius: 16, backgroundColor: theme.raised },
  tiles: { flexDirection: "row", gap: 8 },
  tile: { flex: 1, padding: 12, gap: 6, borderRadius: 20 },
  water: { backgroundColor: theme.waterSurface },
  waterNumber: { color: theme.waterStrong, fontWeight: "700", fontSize: 24, fontVariant: ["tabular-nums"] },
  waterLabel: { color: theme.waterStrong, fontSize: 13 },
  waterButton: { paddingHorizontal: 8, alignSelf: "flex-start" },
  weekNumber: { color: theme.primary, fontWeight: "700", fontSize: 24, fontVariant: ["tabular-nums"] },
  simpleHero: { ...dawnGradient(theme), padding: 16, borderRadius: theme.radius, gap: 12 },
  simpleTitle: { fontSize: 40, lineHeight: 45, letterSpacing: -.8, fontWeight: "700" },
  simpleWeek: { backgroundColor: theme.waterSurface, borderRadius: 20, gap: 8, padding: 16 },
  simpleWeekNumber: { color: theme.waterStrong, fontSize: 40, fontWeight: "700", fontVariant: ["tabular-nums"] },
});

// nnkienn: giữ bố cục và dùng màu từ cài đặt giao diện
const createSettingsStyles = (theme: FitTheme) => StyleSheet.create({
  heading: { gap: 7, paddingVertical: 5 },
  group: { gap: 8 },
  list: { padding: 0, gap: 0 },
  item: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 15, paddingVertical: 12, minHeight: 58 },
  separator: { borderTopColor: theme.border, borderTopWidth: StyleSheet.hairlineWidth },
  itemCopy: { flex: 1, gap: 2 },
  itemTitle: { color: theme.text, fontSize: 16, fontWeight: "700" },
  itemDetail: { color: theme.muted, fontSize: 14, lineHeight: 20 },
});

// nnkienn: cả hàng có thể bấm và trạng thái nhấn rõ trên thiết bị cảm ứng
function SettingRow({ title, detail, onPress, divided = false, disabled = false }: {
  title: string; detail?: string; onPress: () => void; divided?: boolean; disabled?: boolean;
}) {
  const settingsStyles = useThemeStyle(createSettingsStyles);
  const { theme } = useFitAppearance();
  return <ButtonSurface accessibilityLabel={detail ? `${title}. ${detail}` : title}
    disabled={disabled} onPress={onPress}
    style={[settingsStyles.item, divided && settingsStyles.separator]}>
    <View style={settingsStyles.itemCopy}>
      <Text style={settingsStyles.itemTitle}>{title}</Text>
      {detail && <Text style={settingsStyles.itemDetail}>{detail}</Text>}
    </View>
    <Icon name="back" size={18} color={theme.primary} style={{ transform: [{ scaleX: -1 }] }} />
  </ButtonSurface>;
}

// nnkienn: mở phiên native rồi hiển thị tuần và bài tập từ API chung
export default function Home() {
  const overviewStyles = useThemeStyle(createOverviewStyles);
  const settingsStyles = useThemeStyle(createSettingsStyles);
  const styles = useFitStyles();
  const { theme, dark } = useFitAppearance();
  const { t, easy, locale, changeLanguage } = useLanguage();
  const { top } = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const reduce = useReduceMotion();
  const lock = useLocalLock();
  const navigation = useNavigation();
  const settingsShortcut = parseStringParam(useLocalSearchParams().view, ["settings"]);
  const [mode, setMode] = useState<Mode>("standard");
  const [askConfirmation, dialog] = useConfirmDialog();
  const [view, setView] = useState<"home" | "settings" | "account" | "device" | "report">("home");
  const [id, setId] = useState<string>();
  const [status, setStatus] = useState<Status>();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [planReadFailed, setPlanReadFailed] = useState(false);
  const [weekChangeError, setWeekChangeError] = useState("");
  const [creating, setCreating] = useState(false);
  const [planReady, setPlanReady] = useState(false);
  const [verify, setVerify] = useState(false);
  const [edit, setEdit] = useState<"profile" | "screening">();
  const creatingRef = useRef(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [managed, setManaged] = useState(false);
  const [overview, setOverview] = useState<Overview>();
  const [refreshing, setRefreshing] = useState(false);
  const [waterSaving, setWaterSaving] = useState(false);
  const [waterError, setWaterError] = useState("");
  const pendingGlass = useRef<{ id: string; day: string; profile: string }>(undefined);
  const writingGlass = useRef(false);
  const page = useRef<ComponentRef<typeof ScrollView>>(null);
  const weekOffset = useRef(0);
  const week = useWorkoutWeek(id && plan ? id : undefined, plan?.revision);
  useEffect(() => {
    if (!settingsShortcut || !id || !status) return;
    setView("settings");
    router.setParams({ view: undefined });
  }, [id, settingsShortcut, status]);
  // nnkienn: đọc phiên và bước hiện tại của hồ sơ từ backend
  const load = useCallback(async (afterSave?: "saved") => {
    setError("");
    setWeekChangeError("");
    setBusy(true);
    try {
      const session = await storedSession();
      if (!session) {
        setId(undefined); setStatus(undefined); setPlan(null);
        return;
      }
      setManaged(session.managed_profile === true);
      const me = apiData(await nativeApi.GET("/profiles/me"));
      const params = { path: { profile_id: me.id } };
      const health = apiData(await nativeApi.GET("/profiles/{profile_id}/health", { params }));
      let current = null;
      let failed = false;
      if (health.stage === "ready") {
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
  }, [t]);

  // nnkienn: chỉ đóng bước đang sửa khi vừa lưu thành công
  async function finishSetup() {
    await load("saved");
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
    if (!id || !plan || view !== "home") return;
    const standard = mode === "standard";
    return Promise.allSettled([
      nativeApi.GET("/workouts/today", { params: { query: { preview: standard } }, signal }).then(apiData),
      standard ? nativeApi.GET("/meals/today", { params: { query: { limit: 1 } }, signal }).then(apiData) : undefined,
      standard ? nativeApi.GET("/water-logs", { params: { query: { limit: 1 } }, signal })
        .then(result => waterProgressData(result, t.dashboard.waterProgressError)) : undefined,
      standard ? nativeApi.GET("/weight-logs", { params: { query: { limit: 1 } }, signal }).then(apiData) : undefined,
    ]).then(([workout, meals, water, weights]) => {
      if (signal?.aborted) return;
      const errors: string[] = [];
      if (workout.status === "rejected") errors.push(t.dashboard.workoutLoadError);
      if (meals.status === "rejected") errors.push(t.setup.targetError);
      if (water.status === "rejected") errors.push(nativeError(water.reason, {
        sessionExpired: t.sessionExpired, error: t.dashboard.waterLoadError,
      }));
      if (weights.status === "rejected") errors.push(nativeError(weights.reason, t));
      setOverview({
        profile: id, errors,
        workout: workout.status === "fulfilled" ? workout.value : undefined,
        meals: meals.status === "fulfilled" ? meals.value : undefined,
        water: water.status === "fulfilled" ? water.value : undefined,
        weight: weights.status === "fulfilled" ? (weights.value?.[0] ?? null) : undefined,
      });
    });
  }, [id, mode, plan?.id, plan?.revision, t, view]);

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

  const dashboard = view === "home" && status?.stage === "ready" && !!plan && !creating && !planReady && !edit && !verify;
  useLayoutEffect(() => {
    const parent = view === "device" && mode === "simple" ? "account" : view === "account" || view === "device" ? "settings" : "home";
    navigation.setOptions({
      title: view === "report" ? t.journal.reports : view === "home" ? t.brand : easy.settings,
      headerShown: !dashboard,
      headerStyle: { backgroundColor: theme.surface },
      headerTintColor: theme.text,
      statusBarStyle: dark ? "light" : "dark",
      headerRight: id && mode === "simple" ? () => null : LanguageSwitch,
      headerLeft: view !== "home" || edit || verify
        ? () => <ButtonSurface accessibilityLabel={easy.back} onPress={() => {
            if (edit) setEdit(undefined);
            else if (verify) setVerify(false);
            else setView(parent);
            setError("");
          }}
            style={{ minHeight: mode === "simple" ? theme.buttonLargeHeight : theme.buttonIconSize, justifyContent: "center" }}>
            <Text style={mode === "simple" ? styles.simpleBody : styles.link}>{easy.back}</Text>
          </ButtonSurface>
        : undefined,
    });
  }, [navigation, view, mode, edit, verify, dashboard, id, easy, t, styles, theme, dark]);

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

  // nnkienn: giữ lỗi chỉnh lịch ngay cả khi lộ trình cũ bị thay thế
  function updateWeekPlan(next: Plan | null, conflict = "") {
    setPlan(next);
    setWeekChangeError(conflict);
  }

  if (!apiUrl) return <Screen><Notice text={t.apiMissing} alert /></Screen>;
  if (!id || !status) {
    return <Screen>
      {id ? (busy ? <Notice text={t.loading} /> : <>
        <Notice text={error || t.error} alert /><Button title={t.retry} onPress={load} />
      </>) : <SignInForm onSignedIn={load} checkingSession={busy} sessionError={error} />}
    </Screen>;
  }

  const simple = mode === "simple";
  if (view === "report") return <Screen>
    <Text accessibilityRole="header" style={styles.title}>{t.journal.reports}</Text>
    <WeekReport week={week} plan={plan ?? undefined} />
  </Screen>;
  if (view !== "home" && !edit) {
    const title = view === "settings" ? easy.settings
      : view === "account" ? t.security.title : t.security.deviceOptions;
    if (!simple) return <Screen>
      {dialog}
      <View style={settingsStyles.heading}>
        <Text accessibilityRole="header" style={styles.title}>{title}</Text>
        {view === "settings" && <Text style={styles.muted}>{t.settings.description}</Text>}
      </View>
      {!!error && <Notice text={error} alert />}
      {view === "settings" ? <>
        {(status.stage === "ready" || status.stage === "stopped") && <View style={settingsStyles.group}>
          <Text accessibilityRole="header" style={styles.header}>{t.profile}</Text>
          <View style={[styles.panel, settingsStyles.list]}>
            <SettingRow title={t.profileForm.edit} detail={t.settings.profileHint} onPress={() => setEdit("profile")} />
            <SettingRow divided title={t.settings.screening} detail={t.settings.screeningHint} onPress={() => setEdit("screening")} />
          </View>
        </View>}
        <View style={settingsStyles.group}>
          <Text accessibilityRole="header" style={styles.header}>{t.settings.preferences}</Text>
          <View style={[styles.panel, settingsStyles.list]}>
            <SettingRow title={t.entry.changeMode} detail={status.recommended_ui_mode === "simple" ? t.entry.recommendedSimple : t.entry.standard}
              onPress={() => changeMode(id)} disabled={busy} />
            <View style={[settingsStyles.item, settingsStyles.separator]}>
              <Text style={[settingsStyles.itemTitle, settingsStyles.itemCopy]}>{t.settings.language}</Text>
              <LanguageSwitch />
            </View>
            <AppearanceSettings />
          </View>
        </View>
        <View style={settingsStyles.group}>
          <Text accessibilityRole="header" style={styles.header}>{t.settings.account}</Text>
          <View style={[styles.panel, settingsStyles.list]}>
            <SettingRow title={t.security.deviceOptions} onPress={() => setView("device")} />
            <SettingRow divided title={t.logout} detail={t.settings.logoutHint} onPress={confirmSignOut} disabled={busy} />
          </View>
        </View>
      </> : view === "device" && <View style={[styles.panel, settingsStyles.list]}>
        <SettingRow title={lock.enabled ? t.security.disableBiometrics : t.security.enableBiometrics}
          onPress={async () => { setError(await lock.toggle()); }} disabled={busy} />
        {!managed && <SettingRow divided title={t.security.deleteAccount}
          onPress={() => router.push("/delete-account")} disabled={busy} />}
      </View>}
    </Screen>;
    const nextLanguage = locale === "vi" ? "en" : "vi";
    const choices = view === "account" ? [
      { title: t.security.deviceOptions, open: () => setView("device") },
      { title: t.logout, open: confirmSignOut },
    ] : view === "device" ? [
      { title: lock.enabled ? t.security.disableBiometrics : t.security.enableBiometrics,
        open: async () => { setError(await lock.toggle()); } },
      ...(managed ? [] : [{ title: t.security.deleteAccount, open: () => router.push("/delete-account") }]),
    ] : [
      { title: t.entry.changeMode, open: () => changeMode(id) },
      { title: t.security.title, open: () => setView("account") },
      { title: `${t.settings.language}: ${languageNames[nextLanguage]}`, open: async () => {
        const result = await askConfirmation({
          title: t.settings.language, detail: languageNames[nextLanguage], large: true,
          cancelLabel: t.security.cancel, actionLabel: t.coach.continue,
        });
        if (result === "confirmed") await changeLanguage(nextLanguage);
      } },
    ];
    return <Screen>
      {dialog}
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      {!!error && <Notice text={error} alert large />}
      {view === "settings" && <Text style={styles.simpleBody}>{t.entry.simple}</Text>}
      <SimpleSettings key={view} title={title} choices={choices} busy={busy} />
    </Screen>;
  }

  if (status.stage === "verify_email") return <Screen>
    {verify ? <SignInForm initialMode="register" onSignedIn={finishSetup} checkingSession={busy} sessionError={error} />
      : <View style={styles.panel}>
        <CoachHeader title={t.verify} hint={t.coach.checkEmail} simple={simple} />
        <Button title={t.sendVerification} large={simple} onPress={() => setVerify(true)} />
      </View>}
  </Screen>;

  if (edit === "profile" || status.stage === "profile")
    return <CoachProfile id={id} previous={status.health} simple={simple} onSaved={finishSetup} />;
  if (edit === "screening" || status.stage === "screening")
    return <CoachScreening id={id} simple={simple} onSaved={finishSetup} />;
  if (status.stage === "consent")
    return <CoachConsent id={id} version={status.consent_version} simple={simple} onSaved={finishSetup} />;

  if (status.stage === "stopped") return <Screen><View style={styles.panel}>
    <Text accessibilityRole="header" style={styles.title}>{t.plan.stopped}</Text>
    {status.screening && <Notice text={status.screening.advice} alert large={simple} />}
    <Button title={t.screening.repeat} large={simple} onPress={() => setEdit("screening")} />
  </View></Screen>;

  if (planReadFailed) return <Screen><View style={styles.panel}>
    <Text accessibilityRole="header" style={styles.title}>{t.plan.title}</Text>
    <Notice text={error || t.setup.loadError} alert large={simple} />
    <Button title={busy ? t.loading : t.retry} large={simple} disabled={busy} onPress={load} />
  </View></Screen>;

  if (creating || (planReady && plan)) {
    return <PlanBuildStatus simple={simple} onOpen={plan ? () => setPlanReady(false) : undefined} />;
  }
  if (!plan) return <PlanReview status={status} simple={simple} error={error || weekChangeError} busy={busy}
    onCreate={() => generate(id)} onEdit={() => setEdit("profile")} />;

  const ui = overviewStyles;
  const current = overview?.profile === id ? overview : undefined;
  const { workout, meals, water, weight } = current ?? {};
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
      <Button large minimumHeight={64} variant="secondary" title={t.journal.logMeal} onPress={() => router.push("/journal")} />
    </View>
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
            <Text accessibilityRole="header" style={styles.title}>{t.dashboard.today}</Text>
            {values && <Text style={[ui.tag, ui.weekTag]}>
              {t.dashboard.weekProgress.replace("{done}", values.done).replace("{planned}", values.planned)}
            </Text>}
          </View>
          <FitMascotIdle size={68} />
        </View>
        <View style={[styles.panel, ui.session]}>
          {preview && <View style={ui.tagRow}>
            <Text style={ui.tag}>{t.workout.sessionPosition.replace("{number}", number.format(preview.session_number))
              .replace("{total}", number.format(preview.session_count))}</Text>
            <Text style={[ui.tag, ui.skyTag]}>{t.profileForm.settings[preview.setting]}</Text>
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
          <Text style={styles.muted}>{formatPlanDate(weight.day, locale)}</Text></>
          : weight === null && <Text style={styles.muted}>{t.journal.weightEmpty}</Text>}
        <Button title={t.dashboard.logWeight} variant="secondary" leadingIcon="weight"
          onPress={() => router.navigate({ pathname: "/journal", params: { entry: "weight" } })} />
      </View>
      <Text style={styles.muted}>{t.medicalNote}</Text>
    </Screen>
    <FitTabBar active="today" />
  </View>;
}

// nnkienn: hiện các mục cài đặt thành lựa chọn, giữ một nút thao tác và Quay lại trên thanh đầu
function SimpleSettings({ title, choices, busy }: {
  title: string; choices: { title: string; open: () => unknown }[]; busy: boolean;
}) {
  const { t } = useLanguage();
  const styles = useFitStyles();
  const [selected, setSelected] = useState<string>();
  const choice = choices.find(option => option.title === selected);
  return <>
    <View accessibilityRole="radiogroup" accessibilityLabel={title} style={styles.row}>
      {choices.map(option => <ButtonSurface key={option.title} accessibilityRole="radio"
        accessibilityState={{ checked: selected === option.title }} disabled={busy} onPress={() => setSelected(option.title)}
        style={[styles.button, styles.secondary, styles.large, selected === option.title && styles.controlSelected]}>
        <Text style={styles.simpleBody}>{option.title}</Text>
      </ButtonSurface>)}
    </View>
    <Button title={t.coach.continue} large busy={busy} disabled={!choice} onPress={() => { void choice?.open(); }} />
  </>;
}
