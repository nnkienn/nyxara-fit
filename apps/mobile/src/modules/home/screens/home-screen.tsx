import { useLanguage } from "@/components/localization/language";
import { router, useFocusEffect, useNavigation } from "expo-router";
import { useCallback, useLayoutEffect, useState } from "react";
import { Alert, Text, View, Pressable } from "react-native";
import { apiData, FitApiError, theme, type components, type Locale } from "@nyxara-fit/shared";
import { apiUrl, nativeApi, nativeError, storedSession } from "@/client/api";
import { logout } from "@/modules/auth/services/auth";
import { useLocalLock } from "@/modules/auth/components/local-lock";
import { SignInForm } from "@/modules/auth/components/sign-in-form";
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
  const [view, setView] = useState<"home" | "settings" | "today" | "account" | "device">("home");
  const [step, setStep] = useState(0);
  const [id, setId] = useState<string>();
  const [status, setStatus] = useState<Status>();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [managed, setManaged] = useState(false);
  // nnkienn: đọc phiên và bước hiện tại của hồ sơ từ backend
  async function load() {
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
      setId(me.id);
      setMode(me.ui_mode);
      const params = { path: { profile_id: me.id } };
      const health = apiData(await nativeApi.GET("/profiles/{profile_id}/health", { params }));
      setStatus(health);
      setPlan(health.stage === "ready"
        ? apiData(await nativeApi.GET("/plans/{profile_id}", { params })) : null);
    } catch (failure) {
      if (failure instanceof FitApiError && failure.status === 401) {
        setId(undefined); setStatus(undefined); setPlan(null);
      }
      setError(nativeError(failure, t));
    } finally {
      setBusy(false);
    }
  }

  useFocusEffect(useCallback(() => { if (apiUrl) void load(); else setBusy(false); }, []));

  useLayoutEffect(() => {
    const parent = view === "device" ? "account" : view === "account" ? "settings" : "home";
    navigation.setOptions({
      headerLeft: view === "settings" || view === "account" || view === "device"
        ? () => <Pressable accessibilityRole="button" onPress={() => setView(parent)}
            style={{ minHeight: 44, justifyContent: "center" }}>
            <Text style={styles.link}>{easy.back}</Text>
          </Pressable>
        : undefined,
    });
  }, [navigation, view, easy.back]);

  // nnkienn: thoát phiên và dọn dữ liệu đang hiển thị
  async function signOut() {
    setBusy(true);
    setError("");
    try {
      await logout();
      setId(undefined); setStatus(undefined); setPlan(null);
      setView("home"); setStep(0);
    } catch (failure) {
      setError(nativeError(failure, t));
    } finally {
      setBusy(false);
    }
  }

  // nnkienn: tạo kế hoạch bằng cùng điểm vào dùng trên web
  async function generate(profileId: string) {
    setBusy(true);
    setError("");
    try {
      setPlan(apiData(await nativeApi.POST("/plans/{profile_id}", {
        params: { path: { profile_id: profileId } },
      })));
    } catch (failure) {
      setError(nativeError(failure, t));
    } finally {
      setBusy(false);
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

  if (simple) {
    const items = plan?.today_session?.items ?? [];
    const current = view === "today" ? items[step] : undefined;
    const exerciseId = current?.exercise_id;
    return <Screen>
      <Text accessibilityRole="header" style={styles.title}>{current?.name_vi ?? easy.home}</Text>
      {error && <Notice text={error} alert />}
      {status.screening?.result !== "ok" && status.screening?.advice && <Text style={styles.simpleBody}>{status.screening.advice}</Text>}
      {status.stage !== "ready" ? <>
        <Text style={styles.simpleBody}>{status.stage === "verify_email" ? t.emailOnWeb
          : status.stage === "stopped" ? t.plan.stopped : t.completeOnWeb}</Text>
        <Button large title={t.retry} onPress={load} disabled={busy} />
      </> : current && exerciseId ? <>
        <Text style={styles.simpleBody}>{current.explanation}</Text>
        <Button large title={t.exercise} onPress={() =>
          router.push({ pathname: "/exercise/[exerciseId]", params: { exerciseId } })} />
        <Button large secondary title={step + 1 < items.length ? easy.nextExercise : easy.done} onPress={() => {
          if (step + 1 < items.length) setStep(step + 1);
          else setView("home");
        }} />
      </> : !plan ? <>
        <Text style={styles.simpleBody}>{easy.noPlan}</Text>
        <Button large title={easy.makePlan} onPress={() => generate(id)} disabled={busy} />
      </> : items.length ? <Button large title={easy.start} onPress={() => { setStep(0); setView("today"); }} />
        : <Text style={styles.simpleBody}>{plan.today_session ? easy.noExercise : easy.rest}</Text>}
      {!current && <Button large secondary title={easy.settings} onPress={() => setView("settings")} />}
    </Screen>;
  }

  return <Screen>
    <Text accessibilityRole="header" style={styles.title}>{t.plan.title}</Text>
    {error ? <Notice text={error} alert /> : null}
    {status.screening && <Notice text={status.screening.advice} alert={status.stage === "stopped"} />}
    {status.stage !== "ready" && <View style={styles.panel}>
      <Text style={styles.body}>{status.stage === "verify_email" ? t.emailOnWeb
        : status.stage === "stopped" ? t.plan.stopped : t.completeOnWeb}</Text>
      <Button title={t.retry} onPress={load} disabled={busy} secondary />
    </View>}
    {status.stage === "ready" && !plan && <View style={styles.panel}>
      <Text style={styles.body}>{t.plan.empty}</Text>
      <Button title={busy ? t.loading : t.plan.create} onPress={() => generate(id)} disabled={busy} />
    </View>}
    {plan && <>
      <Text style={styles.muted}>{t.plan.from} {formatDay(plan.week_start, locale)}</Text>
      {plan.sessions.map((session) => <View style={styles.panel} key={session.day}>
        <Text accessibilityRole="header" style={styles.header}>{t.plan.session} {formatDay(session.day, locale)}</Text>
        {session.items.map((item, index) => <View key={`${item.pattern}-${index}`} style={[styles.row, styles.divider]}>
          <Text style={[styles.muted, { color: theme.primary }]}>{t.plan.patterns[item.pattern]}</Text>
          {item.exercise_id && <Pressable
            accessibilityRole="link"
            onPress={() => {
              if (item.exercise_id) router.push({ pathname: "/exercise/[exerciseId]", params: { exerciseId: item.exercise_id } });
            }}
            style={{ minHeight: 44, justifyContent: "center" }}>
            <Text style={styles.link}>{item.name_vi}</Text>
          </Pressable>}
          <Text style={styles.body}>{item.explanation}</Text>
        </View>)}
      </View>)}
    </>}
    {status.stage === "ready" && <ExerciseQuestions />}
    <Button title={easy.settings} onPress={() => setView("settings")} secondary />
    <Text style={styles.muted}>{t.medicalNote}</Text>
  </Screen>;
}
