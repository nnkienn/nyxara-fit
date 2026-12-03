import { useLanguage } from "@/components/localization/language";
import { router, useFocusEffect, useNavigation } from "expo-router";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { Alert, Text, View, Pressable } from "react-native";
import { apiData, FitApiError, theme, type components, type Locale } from "@nyxara-fit/shared";
import { apiUrl, nativeApi, nativeError, storedSession } from "@/client/api";
import { logout } from "@/modules/auth/services/auth";
import { useLocalLock } from "@/modules/auth/components/local-lock";
import { SignInForm } from "@/modules/auth/components/sign-in-form";
import { CoachConsent, CoachHeader, CoachProfile, CoachScreening, PlanBuildStatus, PlanReview } from "@/modules/health/components/coach-setup";
import { ExerciseQuestions } from "@/modules/exercises/components/exercise-questions";
import { Button, Notice, Screen, styles } from "@/components/ui/primitives";

type Mode = components["schemas"]["ProfileResponse"]["ui_mode"];
type Status = components["schemas"]["HealthStatus"];
type Plan = components["schemas"]["Plan"];

// nnkienn: định dạng ngày lộ trình đã tính theo hồ sơ
function formatDay(date: string, locale: Locale) {
  return new Intl.DateTimeFormat(locale === "vi" ? "vi-VN" : "en-US", {
    day: "2-digit", month: "2-digit", timeZone: "UTC",
  }).format(new Date(date + "T00:00:00Z"));
}

// nnkienn: mở phiên native rồi hiển thị tuần và bài tập từ API chung
export default function Home() {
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
  const [openDay, setOpenDay] = useState<string>();
  const [showQuestions, setShowQuestions] = useState(false);
  const creatingRef = useRef(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [managed, setManaged] = useState(false);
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

  useFocusEffect(useCallback(() => {
    if (apiUrl && !creatingRef.current) void load();
    else if (!apiUrl) setBusy(false);
  }, [load]));

  useLayoutEffect(() => {
    const parent = view === "device" ? "account" : view === "account" ? "settings" : "home";
    navigation.setOptions({
      headerLeft: view !== "home" || edit || verify
        ? () => <Pressable accessibilityRole="button" onPress={() => {
            if (edit) setEdit(undefined);
            else if (verify) setVerify(false);
            else setView(parent);
          }}
            style={{ minHeight: 44, justifyContent: "center" }}>
            <Text style={styles.link}>{easy.back}</Text>
          </Pressable>
        : undefined,
    });
  }, [navigation, view, edit, verify, easy.back]);

  // nnkienn: thoát phiên và dọn dữ liệu đang hiển thị
  async function signOut() {
    setBusy(true);
    setError("");
    try {
      await logout();
      setId(undefined); setStatus(undefined); setPlan(null);
      setPlanReady(false);
      setVerify(false); setEdit(undefined); setOpenDay(undefined); setShowQuestions(false);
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
          setView("home");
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
  if (view === "settings" || view === "account" || view === "device") {
    const title = view === "settings" ? easy.settings
      : view === "account" ? t.security.title : t.security.deviceOptions;
    return <Screen>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      {error && <Notice text={error} alert />}
      {view === "account" ? <>
        <Button large={simple} title={t.security.deviceOptions} onPress={() => setView("device")} />
        <Button large={simple} title={t.logout} onPress={signOut} disabled={busy} secondary />
      </> : view === "device" ? <>
        <Button large={simple} title={lock.enabled ? t.security.disableBiometrics : t.security.enableBiometrics}
          disabled={busy} onPress={async () => { setError(await lock.toggle()); }} />
        {!managed && <Button large={simple} title={t.security.deleteAccount}
          onPress={() => router.push("/delete-account")} disabled={busy} secondary />}
      </> : <>
        <Text style={simple ? styles.simpleBody : styles.body}>{simple ? t.entry.simple : t.entry.standard}</Text>
        {!simple && status.recommended_ui_mode === "simple" && <Text style={styles.body}>{t.entry.recommendedSimple}</Text>}
        <Button large={simple} title={t.entry.changeMode} onPress={() => changeMode(id)} disabled={busy} />
        <Button large={simple} title={t.security.title} onPress={() => setView("account")} secondary />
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
      <Button large secondary title={easy.settings} onPress={() => setView("settings")} />
    </View>
  </Screen>;

  return <Screen>
    <View style={styles.welcome}>
      <CoachHeader title={t.dashboard.title} hint={t.coach.dashboard} simple={false} />
    </View>
    {error ? <Notice text={error} alert /> : null}
    {status.screening?.result === "caution" && <Notice text={status.screening.advice} />}
    <View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.header}>{t.workout.title}</Text>
      <Text style={styles.body}>{plan.today_session?.items.length ? t.dashboard.todayHint
        : plan.today_session ? t.workout.noExercises : t.workout.restDay}</Text>
      {!!plan.today_session?.items.length && <Button title={t.workout.open} onPress={() => router.push("/workout")} />}
    </View>
    <View style={styles.panel}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: showQuestions }}
        onPress={() => setShowQuestions(open => !open)}
        style={{ minHeight: 48, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
        <Text style={[styles.header, { flex: 1 }]}>{t.coach.askAi}</Text>
        <Text accessible={false} style={styles.link}>{showQuestions ? "−" : "+"}</Text>
      </Pressable>
      <View style={showQuestions ? styles.row : { display: "none" }}>
        <Text style={styles.body}>{t.coach.askHint}</Text><ExerciseQuestions embedded />
      </View>
    </View>
    <View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.header}>{t.plan.title}</Text>
      <Text style={styles.muted}>{t.plan.from} {formatDay(plan.week_start, locale)}</Text>
      {plan.sessions.map((session) => <View style={styles.divider} key={session.day}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: openDay === session.day }}
          onPress={() => setOpenDay(openDay === session.day ? undefined : session.day)}
          style={{ minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text style={styles.header}>{t.plan.session} {formatDay(session.day, locale)}</Text>
          <Text accessible={false} style={styles.link}>{openDay === session.day ? "−" : "+"}</Text>
        </Pressable>
        {openDay === session.day && session.items.map((item, index) => <View key={`${item.pattern}-${index}`} style={styles.row}>
          <Text style={[styles.muted, { color: theme.primaryStrong }]}>{t.plan.patterns[item.pattern]}</Text>
          {item.exercise_id && <Pressable accessibilityRole="link"
            onPress={() => {
              if (item.exercise_id) router.push({ pathname: "/exercise/[exerciseId]", params: { exerciseId: item.exercise_id } });
            }}
            style={{ minHeight: 44, justifyContent: "center" }}>
            <Text style={styles.link}>{item.name_vi}</Text>
          </Pressable>}
          <Text style={styles.body}>{item.explanation}</Text>
        </View>)}
      </View>)}
    </View>
    <Button title={t.profileForm.edit} onPress={() => setEdit("profile")} secondary />
    <Button title={easy.settings} onPress={() => setView("settings")} secondary />
    <Text style={styles.muted}>{t.medicalNote}</Text>
  </Screen>;
}
