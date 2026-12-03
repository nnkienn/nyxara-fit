import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Text, TextInput, View, Pressable } from "react-native";
import { apiData, FitApiError, standard as t, theme, type components } from "@nyxara-fit/shared";
import { apiUrl, login, logout, nativeApi, nativeError, storedSession } from "../api/native-api";
import { Button, Notice, Screen, styles } from "../ui/primitives";

type Status = components["schemas"]["HealthStatus"];
type Plan = components["schemas"]["Plan"];
const localDate = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", timeZone: "UTC" });

// nnkienn: định dạng ngày lộ trình đã tính theo hồ sơ
function formatDay(date: string) {
  return localDate.format(new Date(date + "T00:00:00Z"));
}

// nnkienn: mở phiên native rồi hiển thị tuần và bài tập từ API chung
export default function Home() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [id, setId] = useState<string>();
  const [status, setStatus] = useState<Status>();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");

  // nnkienn: đọc phiên và bước hiện tại của hồ sơ từ backend
  async function load() {
    setError("");
    setBusy(true);
    try {
      if (!await storedSession()) return;
      const me = apiData(await nativeApi.GET("/profiles/me"));
      setId(me.id);
      const params = { path: { profile_id: me.id } };
      const health = apiData(await nativeApi.GET("/profiles/{profile_id}/health", { params }));
      setStatus(health);
      setPlan(health.stage === "ready"
        ? apiData(await nativeApi.GET("/plans/{profile_id}", { params })) : null);
    } catch (failure) {
      if (failure instanceof FitApiError && failure.status === 401) {
        setId(undefined); setStatus(undefined); setPlan(null);
      }
      setError(nativeError(failure));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { if (apiUrl) void load(); else setBusy(false); }, []);

  // nnkienn: đưa mật khẩu ra khỏi bộ nhớ màn hình sau lúc đăng nhập
  async function signIn() {
    setBusy(true);
    setError("");
    try {
      await login({ email: email.trim(), password });
      setPassword("");
      await load();
    } catch (failure) {
      setError(nativeError(failure));
      setBusy(false);
    }
  }

  // nnkienn: thoát phiên và dọn dữ liệu đang hiển thị
  async function signOut() {
    setBusy(true);
    setError("");
    try {
      await logout();
      setId(undefined); setStatus(undefined); setPlan(null); setPassword("");
    } catch (failure) {
      setError(nativeError(failure));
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
      setError(nativeError(failure));
    } finally {
      setBusy(false);
    }
  }

  if (!apiUrl) return <Screen><Notice text={t.apiMissing} alert /></Screen>;
  if (!id || !status) {
    return <Screen>
      {busy ? <Notice text={t.loading} /> : id
        ? <><Notice text={error || t.error} alert /><Button title={t.retry} onPress={load} /></>
        : <View style={styles.panel}>
          <Text accessibilityRole="header" style={styles.title}>{t.login}</Text>
          <Text style={styles.body}>{t.email}</Text>
          <TextInput accessibilityLabel={t.email} autoCapitalize="none" autoCorrect={false}
            autoComplete="email" keyboardType="email-address" value={email}
            onChangeText={setEmail} style={styles.input} />
          <Text style={styles.body}>{t.password}</Text>
          <TextInput accessibilityLabel={t.password} secureTextEntry autoComplete="current-password"
            maxLength={128} value={password} onChangeText={setPassword} style={styles.input} />
          {error ? <Notice text={error} alert /> : null}
          <Button title={t.login} onPress={signIn} disabled={!email.trim() || !password} />
        </View>}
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
      <Text style={styles.muted}>{t.plan.from} {formatDay(plan.week_start)}</Text>
      {plan.sessions.map((session) => <View style={styles.panel} key={session.day}>
        <Text accessibilityRole="header" style={styles.header}>{t.plan.session} {formatDay(session.day)}</Text>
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
    <Button title={t.logout} onPress={signOut} disabled={busy} secondary />
    <Text style={styles.muted}>{t.medicalNote}</Text>
  </Screen>;
}
