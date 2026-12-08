import { LanguageSwitch, useLanguage } from "@/components/localization/language";
import { randomUUID } from "expo-crypto";
import { impactAsync, ImpactFeedbackStyle } from "expo-haptics";
import { router, useFocusEffect, useNavigation } from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentRef } from "react";
import { Alert, Image, ImageBackground, View, RefreshControl, ScrollView, StyleSheet } from "react-native";
import { Text } from "@/components/ui/typography";
import { apiData, FitApiError, formatPlanDate, shiftCalendarDay, type FitTheme, todayAction, waterProgressData, type components } from "@nyxara-fit/shared";
import { useFitAppearance, useThemeStyle } from "@/components/ui/appearance";
import { apiUrl, nativeApi, nativeError, storedSession } from "@/client/api";
import { logout } from "@/modules/auth/services/auth";
import { useLocalLock } from "@/modules/auth/components/local-lock";
import { SignInForm } from "@/modules/auth/components/sign-in-form";
import { CoachConsent, CoachHeader, CoachProfile, CoachScreening, PlanBuildStatus, PlanReview } from "@/modules/health/components/coach-setup";
import { WeekPlan } from "@/modules/workout/components/week-plan";
import { ButtonSurface, Button, Icon, Notice, Rise, Screen, useFitStyles } from "@/components/ui/primitives";
import { AppearanceSettings } from "@/components/ui/appearance-settings";
import { FitTabBar } from "@/components/navigation/fit-tab-bar";
import { FitMascotIdle } from "@/modules/health/components/fit-mascot-activity";
import { NutritionHero, NutritionSkeleton } from "@/modules/journal/components/nutrition-summary";

const trainingPhoto = require("../../../../../web/public/images/dashboard-training.webp");
const shadeLeft = require("../../../../../../packages/shared/assets/shade-left.png");

type Mode = components["schemas"]["ProfileResponse"]["ui_mode"];
type Status = components["schemas"]["HealthStatus"];
type Plan = components["schemas"]["Plan"];
type Overview = {
  profile: string;
  workout?: components["schemas"]["TodayWorkout"];
  meals?: components["schemas"]["DailyMeals"];
  water?: components["schemas"]["WaterDay"];
  errors: string[];
};

// nnkienn: thẻ ảnh buổi tập phủ tối, tiến độ tuần bằng chấm ngày, thẻ nước có ô màu và ly nước
const createOverviewStyles = (theme: FitTheme) => StyleSheet.create({
  heroSkeleton: { marginHorizontal: -12, marginTop: -12, padding: 16, paddingTop: 4, backgroundColor: theme.brand,
    borderBottomLeftRadius: 32, borderBottomRightRadius: 32 },
  photo: { minHeight: 210, justifyContent: "flex-end", overflow: "hidden", borderRadius: 24, backgroundColor: theme.ink },
  photoImage: { borderRadius: 24 },
  photoCopy: { maxWidth: "78%", padding: 18, gap: 6 },
  kicker: { color: theme.onInk, fontSize: 12, fontWeight: "800", letterSpacing: .8, textTransform: "uppercase" },
  photoTitle: { color: theme.onInk, fontSize: 26, fontWeight: "800", letterSpacing: -.8, lineHeight: 30 },
  photoText: { color: theme.onInk, fontSize: 15, lineHeight: 21 },
  photoCount: { color: theme.onInk, fontSize: 14, fontWeight: "700" },
  pill: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, marginTop: 6,
    paddingHorizontal: 18, borderRadius: 99, backgroundColor: theme.onInk },
  pillText: { color: theme.ink, fontSize: 15, fontWeight: "700" },
  cardTitle: { flexShrink: 1, color: theme.text, fontSize: 17, fontWeight: "800" },
  progressHeading: { flexDirection: "row", alignItems: "center", gap: 12 },
  days: { flexDirection: "row", justifyContent: "space-between" },
  day: { alignItems: "center", gap: 6 },
  dot: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: theme.track },
  dotDone: { backgroundColor: theme.primary },
  dotPlanned: { backgroundColor: theme.surface, borderWidth: 1.5, borderColor: theme.inputBorder },
  dotToday: { borderWidth: 2.5, borderColor: theme.primary },
  dotCheck: { color: theme.primaryText, fontSize: 15, fontWeight: "800" },
  dayLabel: { color: theme.muted, fontSize: 12, fontWeight: "700" },
  dayLabelToday: { color: theme.primaryStrong },
  waterHeading: { flexDirection: "row", alignItems: "center", gap: 12 },
  chip: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  waterTotal: { color: theme.muted, fontSize: 14, fontVariant: ["tabular-nums"] },
  waterValue: { color: theme.text, fontSize: 16, fontWeight: "800" },
  waterAdd: { borderRadius: 99, paddingHorizontal: 16 },
  glasses: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  glass: { width: 26, height: 34, justifyContent: "flex-end", overflow: "hidden", borderTopLeftRadius: 6, borderTopRightRadius: 6,
    borderBottomLeftRadius: 10, borderBottomRightRadius: 10, backgroundColor: theme.track },
  glassFill: { backgroundColor: theme.water },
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
  chevron: { color: theme.primaryStrong, fontSize: 23 },
});

// nnkienn: cả hàng có thể bấm và trạng thái nhấn rõ trên thiết bị cảm ứng
function SettingRow({ title, detail, onPress, divided = false, disabled = false }: {
  title: string; detail?: string; onPress: () => void; divided?: boolean; disabled?: boolean;
}) {
  const settingsStyles = useThemeStyle(createSettingsStyles);
  return <ButtonSurface accessibilityLabel={detail ? `${title}. ${detail}` : title}
    disabled={disabled} onPress={onPress}
    style={[settingsStyles.item, divided && settingsStyles.separator]}>
    <View style={settingsStyles.itemCopy}>
      <Text style={settingsStyles.itemTitle}>{title}</Text>
      {detail && <Text style={settingsStyles.itemDetail}>{detail}</Text>}
    </View>
    <Text accessible={false} importantForAccessibility="no" style={settingsStyles.chevron}>›</Text>
  </ButtonSurface>;
}

// nnkienn: mở phiên native rồi hiển thị tuần và bài tập từ API chung
export default function Home() {
  const overviewStyles = useThemeStyle(createOverviewStyles);
  const settingsStyles = useThemeStyle(createSettingsStyles);
  const styles = useFitStyles();
  const { theme, dark } = useFitAppearance();
  const { t, easy, locale } = useLanguage();
  const lock = useLocalLock();
  const navigation = useNavigation();
  const [mode, setMode] = useState<Mode>("standard");
  const [view, setView] = useState<"home" | "settings" | "account" | "device">("home");
  const [id, setId] = useState<string>();
  const [status, setStatus] = useState<Status>();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [planReadFailed, setPlanReadFailed] = useState(false);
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
  // nnkienn: đọc phiên và bước hiện tại của hồ sơ từ backend
  const load = useCallback(async (afterSave?: "saved") => {
    setError("");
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
    if (!id || !plan || mode !== "standard" || view !== "home") return;
    return Promise.allSettled([
      nativeApi.GET("/workouts/today", { signal }).then(apiData),
      nativeApi.GET("/meals/today", { params: { query: { limit: 1 } }, signal }).then(apiData),
      nativeApi.GET("/water-logs", { params: { query: { limit: 1 } }, signal })
        .then(result => waterProgressData(result, t.dashboard.waterProgressError)),
    ]).then(([workout, meals, water]) => {
      if (signal?.aborted) return;
      const errors: string[] = [];
      if (workout.status === "rejected") errors.push(t.dashboard.workoutLoadError);
      if (meals.status === "rejected") errors.push(t.setup.targetError);
      if (water.status === "rejected") errors.push(nativeError(water.reason, {
        sessionExpired: t.sessionExpired, error: t.dashboard.waterLoadError,
      }));
      setOverview({
        profile: id, errors,
        workout: workout.status === "fulfilled" ? workout.value : undefined,
        meals: meals.status === "fulfilled" ? meals.value : undefined,
        water: water.status === "fulfilled" ? water.value : undefined,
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
    try { await loadOverview(); } finally { setRefreshing(false); }
  }

  useLayoutEffect(() => {
    const parent = view === "device" && mode === "simple" ? "account" : view === "account" || view === "device" ? "settings" : "home";
    const overviewHeader = view === "home" && id && status && mode === "standard" && !edit && !verify && Boolean(plan);
    navigation.setOptions({
      title: overviewHeader ? t.dashboard.today : view === "home" ? t.brand : easy.settings,
      headerStyle: { backgroundColor: overviewHeader ? theme.brand : theme.surface },
      headerTintColor: overviewHeader ? theme.onBrand : theme.text,
      headerShadowVisible: !overviewHeader,
      statusBarStyle: overviewHeader || dark ? "light" : "dark",
      headerRight: view === "home" && id && status && mode === "standard" && !edit && !verify
        ? () => <ButtonSurface accessibilityLabel={easy.settings} onPress={() => setView("settings")}
            style={[styles.iconButton, overviewHeader && { backgroundColor: theme.brandTrack, boxShadow: "none" }]}>
            <Icon name="account" color={overviewHeader ? theme.onBrand : theme.text} />
          </ButtonSurface>
        : LanguageSwitch,
      headerLeft: view !== "home" || edit || verify
        ? () => <ButtonSurface onPress={() => {
            if (edit) setEdit(undefined);
            else if (verify) setVerify(false);
            else setView(parent);
            setError("");
          }}
            style={{ minHeight: 44, justifyContent: "center" }}>
            <Text style={styles.link}>{easy.back}</Text>
          </ButtonSurface>
        : undefined,
    });
  }, [navigation, view, mode, edit, verify, id, status, plan, easy.back, easy.settings, t.brand, t.dashboard.today, styles, theme, dark]);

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
  function changeMode(profileId: string) {
    Alert.alert(t.entry.changeMode, t.entry.confirmMode, [
      { text: t.security.cancel, style: "cancel" },
      { text: mode === "simple" ? t.entry.standard : t.entry.simple, onPress: async () => {
        setBusy(true);
        setError("");
        try {
          const me = apiData(await nativeApi.PATCH("/profiles/{profile_id}", {
            params: { path: { profile_id: profileId } },
            body: { ui_mode: mode === "simple" ? "standard" : "simple" },
          }));
          setMode(me.ui_mode);
        } catch (failure) {
          setError(nativeError(failure, t));
        } finally {
          setBusy(false);
        }
      } },
    ]);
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
  if (view !== "home" && !edit) {
    const title = view === "settings" ? easy.settings
      : view === "account" ? t.security.title : t.security.deviceOptions;
    // nnkienn: xác nhận đăng xuất trước khi thu hồi phiên trên thiết bị
    const confirmSignOut = () => Alert.alert(t.logout, t.settings.confirmLogout, [
      { text: t.security.cancel, style: "cancel" }, { text: t.logout, style: "destructive", onPress: signOut },
    ]);
    if (!simple) return <Screen>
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
    return <Screen>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      {!!error && <Notice text={error} alert large />}
      {view === "account" ? <>
        <Button large={simple} title={t.security.deviceOptions} onPress={() => setView("device")} />
        <Button large={simple} title={t.logout} onPress={confirmSignOut} disabled={busy} variant="secondary" />
      </> : view === "device" ? <>
        <Button large={simple} title={lock.enabled ? t.security.disableBiometrics : t.security.enableBiometrics}
          disabled={busy} onPress={async () => { setError(await lock.toggle()); }} />
        {!managed && <Button large={simple} title={t.security.deleteAccount} variant="destructive"
          onPress={() => router.push("/delete-account")} disabled={busy} />}
      </> : <>
        <Text style={simple ? styles.simpleBody : styles.body}>{simple ? t.entry.simple : t.entry.standard}</Text>
        <Button large={simple} title={t.entry.changeMode} onPress={() => changeMode(id)} disabled={busy} />
        <Button large={simple} title={t.security.title} onPress={() => setView("account")} variant="secondary" />
      </>}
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

  const body = simple ? styles.simpleBody : styles.body;
  if (creating || (planReady && plan)) {
    return <PlanBuildStatus simple={simple} onOpen={plan ? () => setPlanReady(false) : undefined} />;
  }
  if (!plan) return <PlanReview status={status} simple={simple} error={error} busy={busy}
    onCreate={() => generate(id)} onEdit={() => setEdit("profile")} />;

  if (simple) return <Screen>
    <View style={styles.panel}>
      <CoachHeader title={easy.home} hint={t.coach.simpleDashboard} simple />
      {status.screening?.result === "caution" && <Notice text={status.screening.advice} large />}
      {error ? <Notice text={error} alert large /> : null}
      {plan.today_session?.items.length ? <Button large title={t.workout.open} onPress={() => router.push("/workout")} />
        : <Text style={body}>{plan.today_session ? easy.noExercise : easy.rest}</Text>}
      <Button large variant="secondary" title={easy.settings} onPress={() => setView("settings")} />
    </View>
  </Screen>;

  const current = overview?.profile === id ? overview : undefined;
  const workout = current?.workout;
  const meals = current?.meals;
  const water = current?.water;
  const activity = workout && todayAction(t, workout.status);
  const number = new Intl.NumberFormat(locale);

  return <View style={{ flex: 1, backgroundColor: theme.background }}>
    <Screen ref={page} compact refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refreshOverview} tintColor={theme.onBrand} />}>
      {meals ? <Rise><NutritionHero meals={meals} date={formatPlanDate(meals.day, locale)} /></Rise>
        : !current && <View style={overviewStyles.heroSkeleton}><NutritionSkeleton /></View>}
      {error ? <Notice text={error} alert /> : null}
      {status.screening?.result === "caution" && <Notice text={status.screening.advice} />}
      <Rise delay={80}><ImageBackground source={trainingPhoto} resizeMode="cover" style={overviewStyles.photo} imageStyle={overviewStyles.photoImage}>
        <Image source={shadeLeft} resizeMode="stretch" style={StyleSheet.absoluteFill} accessible={false} />
        <View style={overviewStyles.photoCopy}>
          <Text style={overviewStyles.kicker}>{t.dashboard.nextAction}</Text>
          <Text accessibilityRole="header" style={overviewStyles.photoTitle}>{workout?.exercise?.name_vi ?? t.dashboard.training}</Text>
          {activity && <Text style={overviewStyles.photoText}>{activity.hint}</Text>}
          {workout?.status === "ready" && workout.exercise_count !== undefined && <Text style={overviewStyles.photoCount}>
            {t.dashboard.exerciseCount.replace("{count}", number.format(workout.exercise_count))}
          </Text>}
          {!current && <Text style={overviewStyles.photoText}>{t.loading}</Text>}
          {(activity || current) && <ButtonSurface accessibilityLabel={activity?.label ?? t.workout.open} style={overviewStyles.pill}
            pressedStyle={{ backgroundColor: theme.onInk }} onPress={() => {
              if (activity?.destination === "week") page.current?.scrollTo({ y: weekOffset.current, animated: true });
              else router.navigate("/workout");
            }}>
            <Icon name="play" size={14} color={theme.ink} />
            <Text style={overviewStyles.pillText}>{activity?.label ?? t.workout.open}</Text>
          </ButtonSurface>}
        </View>
      </ImageBackground></Rise>
      <Rise delay={140}><WeekProgress plan={plan} profileId={id} today={meals?.day ?? water?.day} /></Rise>
      <Rise delay={200}><View style={styles.panel}>
        <View style={overviewStyles.waterHeading}>
          <View style={[overviewStyles.chip, { backgroundColor: theme.waterSurface }]}><Icon name="water" color={theme.water} /></View>
          <View style={{ flex: 1 }}>
            <Text accessibilityRole="header" style={overviewStyles.cardTitle}>{t.dashboard.water}</Text>
            {water && <Text accessibilityLiveRegion="polite" style={overviewStyles.waterTotal}>
              <Text style={overviewStyles.waterValue}>{number.format(water.total_ml)}</Text> / {number.format(water.goal_ml)} {t.dashboard.milliliter}
            </Text>}
          </View>
          {water && <ButtonSurface accessibilityState={{ busy: waterSaving }} disabled={waterSaving} onPress={logGlass}
            accessibilityLabel={waterError ? t.retry : t.dashboard.waterQuickAdd.replace("{amount}", number.format(water.glass_ml))}
            style={[styles.button, styles.secondary, overviewStyles.waterAdd]}>
            <Text style={[styles.buttonText, styles.secondaryText]}>{waterError ? t.retry : `+ ${number.format(water.glass_ml)} ${t.dashboard.milliliter}`}</Text>
          </ButtonSurface>}
        </View>
        {water && <View style={overviewStyles.glasses} accessible={false}>
          {water.glasses_ml.map((ml, index) => <View key={index} style={overviewStyles.glass}>
            <View style={[overviewStyles.glassFill, { height: `${ml / water.glass_ml * 100}%` }]} />
          </View>)}
        </View>}
        {water && <Text style={styles.muted}>{t.dashboard.waterTrackingGoal} · {water.remaining_ml === 0
          ? t.dashboard.waterGoalReached
          : t.dashboard.waterRemaining.replace("{amount}", number.format(water.remaining_ml))}</Text>}
        {!!waterError && <Notice text={waterError} alert />}
        {current?.errors.map(message => <Notice key={message} text={message} alert />)}
        {!!current?.errors.length && <Button title={t.retry} variant="secondary" onPress={refreshOverview} disabled={refreshing} />}
      </View></Rise>
      <Rise delay={260}><View onLayout={event => { weekOffset.current = event.nativeEvent.layout.y; }}>
        <WeekPlan key={plan.id} plan={plan} profileId={id} onChange={setPlan} />
      </View></Rise>
      <Text style={styles.muted}>{t.medicalNote}</Text>
    </Screen>
    <FitTabBar active="today" />
  </View>;
}

// nnkienn: số buổi đã tập lấy từ báo cáo tuần, ngày có lịch lấy từ lộ trình, đủ bảy ngày theo start_day của backend
function WeekProgress({ plan, profileId, today }: { plan: Plan; profileId: string; today?: string }) {
  const ui = useThemeStyle(createOverviewStyles);
  const styles = useFitStyles();
  const { t, locale } = useLanguage();
  const [report, setReport] = useState<components["schemas"]["ActivityReport"]>();
  useEffect(() => {
    if (!today) return;
    const controller = new AbortController();
    void nativeApi.GET("/profiles/{profile_id}/reports", {
      params: { path: { profile_id: profileId }, query: { period: "week", day: today } }, signal: controller.signal,
    }).then(apiData).then(result => { if (!controller.signal.aborted) setReport(result); }).catch(() => undefined);
    return () => controller.abort();
  }, [profileId, today, plan.revision]);
  if (!report) return null;
  const planned = new Set(plan.sessions.map(session => session.day));
  const done = new Set(report.days.filter(entry => entry.completed_workouts > 0).map(entry => entry.day));
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
  return <View style={styles.panel}>
    <View style={ui.progressHeading}>
      <FitMascotIdle size={44} />
      <Text accessibilityRole="header" style={ui.cardTitle}>{t.dashboard.weekProgress
        .replace("{done}", String(report.current.totals.completed_workouts)).replace("{planned}", String(plan.sessions.length))}</Text>
    </View>
    <View style={ui.days} accessibilityLabel={t.dashboard.weekDays}>
      {Array.from({ length: 7 }, (_, offset) => shiftCalendarDay(report.current.start_day, offset)).map((day, index) => {
        const state = done.has(day) ? "done" : planned.has(day) ? "planned" : "rest";
        const label = state === "done" ? t.dashboard.weekDone : state === "planned" ? t.dashboard.weekPlanned : t.dashboard.weekRest;
        const current = day === today;
        return <Rise key={day} delay={200 + index * 40} style={ui.day}>
          <View accessible accessibilityLabel={`${formatPlanDate(day, locale)}: ${label}`} style={ui.day}>
            <View style={[ui.dot, state === "done" && ui.dotDone, state === "planned" && ui.dotPlanned, current && ui.dotToday]}>
              {state === "done" && <Text style={ui.dotCheck}>✓</Text>}
            </View>
            <Text style={[ui.dayLabel, current && ui.dayLabelToday]}>{weekday.format(new Date(day + "T00:00:00Z"))}</Text>
          </View>
        </Rise>;
      })}
    </View>
  </View>;
}
