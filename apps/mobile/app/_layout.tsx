import { Stack } from "expo-router";
import { useFonts } from "expo-font";
import { LanguageProvider, LanguageSwitch, useLanguage } from "@/components/localization/language";
import { AppearanceProvider, useFitAppearance } from "@/components/ui/appearance";
import { LocalLock } from "@/modules/auth/components/local-lock";
import { fitFont, fitFonts } from "@/components/ui/typography";

// nnkienn: dùng điều hướng native để quay lại hướng dẫn hoặc lộ trình
export default function Layout() {
  const [loaded, error] = useFonts(fitFonts);
  if (!loaded && !error) return null;
  return <LanguageProvider><AppearanceProvider><Navigation fontFamily={loaded ? fitFont : undefined} /></AppearanceProvider></LanguageProvider>;
}

// nnkienn: dịch nhãn thanh điều hướng và hiện nút VI/EN
function Navigation({ fontFamily }: { fontFamily?: string }) {
  const { t } = useLanguage();
  const { theme, dark } = useFitAppearance();
  return <LocalLock><Stack screenOptions={{
    headerStyle: { backgroundColor: theme.surface },
    headerTintColor: theme.text,
    headerTitleStyle: { fontFamily },
    headerBackTitleStyle: { fontFamily },
    contentStyle: { backgroundColor: theme.background },
    statusBarStyle: dark ? "light" : "dark",
    headerBackTitle: t.back,
    headerRight: LanguageSwitch,
  }}>
    {/* nnkienn: ba màn chính đổi qua thanh tab nên không có nút lùi, không vuốt lùi và chuyển bằng mờ dần */}
    <Stack.Screen name="index" options={{ title: t.brand, animation: "fade" }} />
    <Stack.Screen name="workout" options={{ title: t.workout.title, animation: "fade", headerBackVisible: false, gestureEnabled: false }} />
    <Stack.Screen name="journal" options={{ title: t.journal.title, animation: "fade", headerBackVisible: false, gestureEnabled: false }} />
    <Stack.Screen name="exercise/[exerciseId]" options={{ title: t.exercise }} />
    <Stack.Screen name="delete-account" options={{ title: t.security.deleteAccount }} />
    <Stack.Screen name="managed-login" options={{ title: t.security.managedLogin }} />
    <Stack.Screen name="oauth-return" options={{ title: t.login }} />
  </Stack></LocalLock>;
}
