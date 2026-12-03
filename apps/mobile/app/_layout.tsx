import { Stack } from "expo-router";
import { theme } from "@nyxara-fit/shared";
import { LanguageProvider, LanguageSwitch, useLanguage } from "@/components/localization/language";
import { LocalLock } from "@/modules/auth/components/local-lock";

// nnkienn: dùng điều hướng native để quay lại hướng dẫn hoặc lộ trình
export default function Layout() {
  return <LanguageProvider><Navigation /></LanguageProvider>;
}

// nnkienn: dịch nhãn thanh điều hướng và hiện nút VI/EN
function Navigation() {
  const { t } = useLanguage();
  return <LocalLock><Stack screenOptions={{
    headerStyle: { backgroundColor: theme.surface },
    headerTintColor: theme.text,
    contentStyle: { backgroundColor: theme.background },
    headerBackTitle: t.back,
    headerRight: LanguageSwitch,
  }}>
    <Stack.Screen name="index" options={{ title: t.brand }} />
    <Stack.Screen name="workout" options={{ title: t.workout.title }} />
    <Stack.Screen name="exercise/[exerciseId]" options={{ title: t.exercise }} />
    <Stack.Screen name="delete-account" options={{ title: t.security.deleteAccount }} />
    <Stack.Screen name="managed-login" options={{ title: t.security.managedLogin }} />
    <Stack.Screen name="oauth-return" options={{ title: t.login }} />
  </Stack></LocalLock>;
}
