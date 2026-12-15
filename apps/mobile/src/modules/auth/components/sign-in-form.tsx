import { useLanguage } from "@/components/localization/language";
import * as AppleAuthentication from "expo-apple-authentication";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useFitAppearance } from "@/components/ui/appearance";
import { Text, TextInput } from "@/components/ui/typography";
import { apiData, FitApiError } from "@nyxara-fit/shared";
import { mobileHeaders, nativeError, publicApi } from "@/client/api";
import { Button, ButtonSurface, Notice, useFitStyles } from "@/components/ui/primitives";
import { LegalLinks } from "@/modules/health/components/legal-links";
import { confirmMfa, login } from "../services/auth";
import { availableProviders, loginProvider, usesNativeApple, type Provider } from "../services/provider-login";

type Mode = "login" | "register" | "forgot";

// nnkienn: nút Facebook đúng màu nhận diện, dùng OAuth trình duyệt hệ thống nên không kích hoạt ATT
function FacebookButton({ title, disabled, onPress }: { title: string; disabled: boolean; onPress: () => void }) {
  const styles = useFitStyles();
  return <ButtonSurface disabled={disabled} onPress={onPress} accessibilityLabel={title}
    style={[styles.button, { backgroundColor: "#1877F2", borderWidth: 1.5, borderColor: "#1877F2" }]}
    pressedStyle={{ backgroundColor: "#1464CC" }}>
    <View style={{ width: 24, height: 24, borderRadius: 5, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" }}
      accessible={false} importantForAccessibility="no">
      <Svg width={18} height={18} viewBox="0 0 24 24">
        <Path d="M13.5 21v-7.5h2.5l.4-3h-2.9V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.8 1.4-3.8 3.9v2.3H8v3h2.5V21h3z" fill="#1877F2" />
      </Svg>
    </View>
    <Text style={[styles.buttonText, { color: "#fff" }]}>{title}</Text>
  </ButtonSurface>;
}

// nnkienn: dùng cùng các bước xác thực trên app với bàn phím, autofill và liên kết pháp lý trước đăng nhập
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
  const [legalAccepted, setLegalAccepted] = useState(false);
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
    setLegalAccepted(false);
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

  // nnkienn: giữ nút Apple native chuẩn Apple HIG trên iOS và hỗ trợ đầy đủ Google, Facebook, Apple Web
  async function signInProvider(provider: Provider) {
    setBusy(true);
    setError("");
    try {
      const result = await loginProvider(provider, inviteCode);
      if (!usesNativeApple(provider)) router.dismissTo("/");
      if (result) setChallenge(result);
      else if (result !== null) await onSignedIn();
    } catch (failure) {
      if (!usesNativeApple(provider)) router.dismissTo("/");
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
    : Boolean(email.trim()) && (mode === "forgot" || (password.length >= (mode === "register" ? 8 : 1) && (mode !== "register" || legalAccepted)));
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
        {mode === "register" && <ButtonSurface accessibilityRole="checkbox"
          accessibilityState={{ checked: legalAccepted, disabled: busy }}
          accessibilityLabel={t.entry.legalAccept} disabled={busy}
          onPress={() => setLegalAccepted(value => !value)}
          style={[styles.button, styles.secondary, legalAccepted && styles.controlSelected, { justifyContent: "flex-start" }]}>
          <Text style={styles.body}>{legalAccepted ? "☑ " : "☐ "}{t.entry.legalAccept}</Text>
        </ButtonSurface>}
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
        {providers?.includes("apple") && (Platform.OS === "ios"
          ? <View pointerEvents={busy ? "none" : "auto"} style={busy ? { opacity: 0.6 } : undefined}>
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
              buttonStyle={dark ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
              cornerRadius={theme.buttonRadius} style={{ width: "100%", height: theme.buttonHeight }} onPress={() => void signInProvider("apple")} />
          </View>
          : <Button title={t.security.continueWith + " " + t.security.apple}
            icon={require("../../../../../../packages/shared/assets/sign-in-apple.png")}
            variant="secondary" disabled={busy} onPress={() => signInProvider("apple")} />)}
        {providers?.includes("google") && <Button title={t.security.continueWith + " " + t.security.google}
          icon={require("../../../../../../packages/shared/assets/sign-in-google.png")}
          variant="secondary" disabled={busy} onPress={() => signInProvider("google")} />}
        {providers?.includes("facebook") && <FacebookButton
          title={t.security.continueWith + " " + t.security.facebook}
          disabled={busy} onPress={() => void signInProvider("facebook")} />}
      </>}
      {!enteringCode && <View style={{ gap: 4 }}>
        <Text style={styles.muted}>{t.entry.legalNotice}</Text>
        <LegalLinks simple={false} />
      </View>}
    </View>
  </>;
}
