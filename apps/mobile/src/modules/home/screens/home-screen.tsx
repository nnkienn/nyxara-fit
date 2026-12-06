import { LanguageSwitch, useLanguage } from "@/components/localization/language";
import { router, useFocusEffect, useNavigation } from "expo-router";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { Alert, View, Pressable, StyleSheet } from "react-native";
import { Text } from "@/components/ui/typography";
import { apiData, FitApiError, theme, type components } from "@nyxara-fit/shared";
import { apiUrl, nativeApi, nativeError, storedSession } from "@/client/api";
import { logout } from "@/modules/auth/services/auth";
import { useLocalLock } from "@/modules/auth/components/local-lock";
import { SignInForm } from "@/modules/auth/components/sign-in-form";
import { CoachConsent, CoachHeader, CoachProfile, CoachScreening, PlanBuildStatus, PlanReview } from "@/modules/health/components/coach-setup";
import { ExerciseQuestions } from "@/modules/exercises/components/exercise-questions";
import { WeekPlan } from "@/modules/workout/components/week-plan";
import { Button, Notice, Screen, styles } from "@/components/ui/primitives";

type Mode = components["schemas"]["ProfileResponse"]["ui_mode"];
type Status = components["schemas"]["HealthStatus"];
type Plan = components["schemas"]["Plan"];

const settingsStyles = StyleSheet.create({
  heading: { gap: 7, paddingVertical: 5 },
  group: { gap: 8 },
  list: { padding: 0, gap: 0 },
  item: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 15, paddingVertical: 12, minHeight: 58 },
  separator: { borderTopColor: theme.border, borderTopWidth: StyleSheet.hairlineWidth },
  itemCopy: { flex: 1, gap: 2 },
  itemTitle: { color: theme.text, fontSize: 16, fontWeight: "700" },
  itemDetail: { color: theme.muted, fontSize: 14, lineHeight: 20 },
  chevron: { color: theme.primaryStrong, fontSize: 23 },
  pressed: { backgroundColor: theme.soft },
});

// nnkienn: cả hàng có thể bấm và trạng thái nhấn rõ trên thiết bị cảm ứng
function SettingRow({ title, detail, onPress, divided = false, disabled = false }: {
  title: string; detail?: string; onPress: () => void; divided?: boolean; disabled?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={detail ? `${title}. ${detail}` : title}
    accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [settingsStyles.item, divided && settingsStyles.separator,
      pressed && settingsStyles.pressed, disabled && styles.inactive]}>
    <View style={settingsStyles.itemCopy}>
      <Text style={settingsStyles.itemTitle}>{title}</Text>
      {detail && <Text style={settingsStyles.itemDetail}>{detail}</Text>}
    </View>
    <Text accessible={false} importantForAccessibility="no" style={settingsStyles.chevron}>›</Text>
  </Pressable>;
}

// nnkienn: mở phiên native rồi hiển thị tuần và bài tập từ API chung
export default function Home() {
  const { t, easy } = useLanguage();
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
    const parent = view === "device" && mode === "simple" ? "account" : view === "account" || view === "device" ? "settings" : "home";
    navigation.setOptions({
      title: view === "home" ? t.brand : easy.settings,
      headerRight: view === "home" && id && status && mode === "standard" && !edit && !verify
        ? () => <Pressable accessibilityRole="button" onPress={() => setView("settings")}
            style={{ minHeight: 44, justifyContent: "center" }}><Text style={styles.link}>{easy.settings}</Text></Pressable>
        : LanguageSwitch,
      headerLeft: view !== "home" || edit || verify
        ? () => <Pressable accessibilityRole="button" onPress={() => {
            if (edit) setEdit(undefined);
            else if (verify) setVerify(false);
            else setView(parent);
            setError("");
          }}
            style={{ minHeight: 44, justifyContent: "center" }}>
            <Text style={styles.link}>{easy.back}</Text>
          </Pressable>
        : undefined,
    });
  }, [navigation, view, mode, edit, verify, id, status, easy.back, easy.settings, t.brand]);

  // nnkienn: thoát phiên và dọn dữ liệu đang hiển thị
  async function signOut() {
    setBusy(true);
    setError("");
    try {
      await logout();
      setId(undefined); setStatus(undefined); setPlan(null);
      setPlanReady(false);
      setVerify(false); setEdit(undefined); setShowQuestions(false);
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
        <Button large={simple} title={t.logout} onPress={confirmSignOut} disabled={busy} secondary />
      </> : view === "device" ? <>
        <Button large={simple} title={lock.enabled ? t.security.disableBiometrics : t.security.enableBiometrics}
          disabled={busy} onPress={async () => { setError(await lock.toggle()); }} />
        {!managed && <Button large={simple} title={t.security.deleteAccount}
          onPress={() => router.push("/delete-account")} disabled={busy} secondary />}
      </> : <>
        <Text style={simple ? styles.simpleBody : styles.body}>{simple ? t.entry.simple : t.entry.standard}</Text>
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
    <Button title={t.journal.title} onPress={() => router.push("/journal")} secondary />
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
    <WeekPlan key={plan.id} plan={plan} profileId={id} onChange={setPlan} />
    <Text style={styles.muted}>{t.medicalNote}</Text>
  </Screen>;
}
