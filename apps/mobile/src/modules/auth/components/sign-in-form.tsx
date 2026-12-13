import { useLanguage } from "@/components/localization/language";
import * as AppleAuthentication from "expo-apple-authentication";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useFitAppearance } from "@/components/ui/appearance";
import { Text, TextInput } from "@/components/ui/typography";
import { apiData, FitApiError } from "@nyxara-fit/shared";
import { mobileHeaders, nativeError, publicApi } from "@/client/api";
import { Button, Notice, useFitStyles } from "@/components/ui/primitives";
import { confirmMfa, login } from "../services/auth";
import { availableProviders, loginProvider, type Provider } from "../services/provider-login";

type Mode = "login" | "register" | "forgot";

// nnkienn: dùng cùng các bước xác thực trên app với bàn phím và autofill theo loại ô nhập
export function SignInForm({ onSignedIn, checkingSession, sessionError, initialMode = "login" }: {
  onSignedIn: () => Promise<void>;
  checkingSession: boolean;
  sessionError: string;
  initialMode?: Mode;
}) {
  const styles = useFitStyles();
  const { theme, dark } = useFitAppearance();
  const { t } = useLanguage();
  const { invite } = useLocalSearchParams();
  const inviteCode = typeof invite === "string" ? invite : undefined;
  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [registration, setRegistration] = useState<string>();
  const [challenge, setChallenge] = useState<string>();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [providers, setProviders] = useState<Provider[] | null>(null);

  useEffect(() => { setError(sessionError); }, [sessionError]);
  useEffect(() => {
    void availableProviders().then(setProviders).catch((failure: unknown) => setError(nativeError(failure, t)));
  }, []);

  // nnkienn: chuyển bước rõ ràng và xóa dữ liệu nhạy cảm khỏi form cũ
  function switchMode(next: Mode) {
    setMode(next);
    setRegistration(undefined);
    setChallenge(undefined);
    setPassword("");
    setCode("");
    setError("");
    setNotice("");
  }

  // nnkienn: gửi đăng ký, phục hồi qua email hoặc đăng nhập qua SecureStore hiện có
  async function submit(resend = false) {
    setBusy(true);
    setError("");
    setNotice("");
    const body = { email: email.trim(), password };
    try {
      if (mode === "forgot") {
        apiData(await publicApi.POST("/auth/forgot-password", {
          headers: mobileHeaders, body: { email: body.email },
        }));
        setNotice(t.security.resetRequested);
        return;
      }
      if (mode === "register" && (!registration || resend)) {
        const result = apiData(await publicApi.POST("/auth/register", {
          headers: mobileHeaders, body: { ...body, invite_code: inviteCode },
        }));
        setRegistration(result.registration_id);
        setCode("");
        if (resend) setNotice(t.entry.emailSent);
        return;
      }
      if (registration) {
        apiData(await publicApi.POST("/auth/verify-email", {
          headers: mobileHeaders, body: { registration_id: registration, code: code.trim() },
        }));
        setRegistration(undefined);
        setMode("login");
      }
      if (challenge) {
        await confirmMfa(challenge, code.trim());
        setChallenge(undefined);
      } else {
        const next = await login(body);
        if (next) {
          setChallenge(next);
          setPassword("");
          setCode("");
          return;
        }
      }
      setPassword("");
      setCode("");
      await onSignedIn();
    } catch (failure) {
      setError(failure instanceof FitApiError && failure.message ? failure.message : nativeError(failure, t));
    } finally {
      setBusy(false);
    }
  }

  // nnkienn: giữ nút Apple native và dùng lại bước nhập mã xác thực
  async function signInProvider(provider: Provider) {
    setBusy(true);
    setError("");
    try {
      const result = await loginProvider(provider, inviteCode);
      if (provider === "google") router.dismissTo("/");
      if (result) setChallenge(result);
      else if (result !== null) await onSignedIn();
    } catch (failure) {
      if (provider === "google") router.dismissTo("/");
      setError(nativeError(failure, t));
    } finally {
      setBusy(false);
    }
  }

  if (checkingSession) return <Notice text={t.loading} />;
  const enteringCode = Boolean(challenge || registration);
  const loginForm = mode === "login" && !enteringCode;
  const title = challenge ? t.security.twoFactor : registration ? t.verify
    : mode === "login" ? t.login : mode === "register" ? t.register : t.security.forgotPassword;
  const caption = challenge ? t.security.twoFactorPrompt : registration ? t.verificationDescription
    : mode === "login" ? t.entry.securityIntro : mode === "register" ? t.entry.registerIntro : "";
  const canSubmit = enteringCode ? (registration ? /^[0-9]{6}$/.test(code) : code.trim().length >= 6)
    : Boolean(email.trim()) && (mode === "forgot" || password.length >= (mode === "register" ? 8 : 1));
  return <>
    {loginForm && <View style={styles.welcome}>
      <Text style={styles.welcomeTitle}>{t.entry.headline} {t.entry.headlineAccent}</Text>
    </View>}
    <View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      {caption ? <Text style={styles.muted}>{caption}</Text> : null}
      {loginForm && <Button title={t.security.managedLogin} variant="secondary" disabled={busy} onPress={() => router.push("/managed-login")} />}
      {enteringCode ? <>
        <Text style={styles.body}>{challenge ? t.security.twoFactorCode : t.verificationCode}</Text>
        <TextInput key="code" accessibilityLabel={challenge ? t.security.twoFactorCode : t.verificationCode}
          autoCapitalize="none" autoCorrect={false} autoComplete="one-time-code"
          keyboardType={registration ? "number-pad" : "default"} maxLength={registration ? 6 : 16}
          value={code} onChangeText={setCode} editable={!busy} style={styles.input} />
      </> : <>
        <Text style={styles.body}>{t.email}</Text>
        <TextInput accessibilityLabel={t.email} autoCapitalize="none" autoCorrect={false}
          autoComplete="email" keyboardType="email-address" value={email} maxLength={254}
          onChangeText={setEmail} editable={!busy} style={styles.input} />
        {mode !== "forgot" && <>
          <Text style={styles.body}>{t.password}</Text>
          <TextInput accessibilityLabel={t.password} secureTextEntry
            autoComplete={mode === "register" ? "new-password" : "current-password"}
            maxLength={128} value={password} onChangeText={setPassword} editable={!busy} style={styles.input} />
          {mode === "register" && <Text style={styles.muted}>{t.passwordHint}</Text>}
        </>}
      </>}
      {error ? <Notice text={error} alert /> : null}
      {notice ? <Notice text={notice} /> : null}
      <Button title={busy ? t.loading : enteringCode ? t.confirmCode : mode === "forgot" ? t.security.sendReset : title}
        onPress={() => submit()} disabled={busy || !canSubmit} />
      {registration && <Button title={t.entry.resend} variant="secondary" disabled={busy} onPress={() => submit(true)} />}
      {!loginForm && <Button title={registration ? t.entry.changeEmail : t.back} variant="secondary" disabled={busy}
        onPress={() => switchMode(registration ? "register" : "login")} />}
      {loginForm && <>
        <Button title={t.register} variant="secondary" disabled={busy} onPress={() => switchMode("register")} />
        <Button title={t.security.forgotPassword} variant="secondary" disabled={busy} onPress={() => switchMode("forgot")} />
        <Button title={t.security.continueWith + " " + t.security.google}
          icon={require("../../../../../../packages/shared/assets/sign-in-google.png")}
          variant="secondary" disabled={busy || !providers?.includes("google")} onPress={() => signInProvider("google")} />
        {providers?.includes("apple") && !busy ? <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
          buttonStyle={dark ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
          cornerRadius={theme.buttonRadius} style={{ width: "100%", height: theme.buttonHeight }} onPress={() => void signInProvider("apple")} />
          : <Button title={t.security.continueWith + " " + t.security.apple}
            icon={require("../../../../../../packages/shared/assets/sign-in-apple.png")}
            variant="secondary" disabled onPress={() => signInProvider("apple")} />}
        {providers && providers.length < 2 && <Text style={styles.muted}>{t.security.providerUnavailable}</Text>}
      </>}
    </View>
  </>;
}
