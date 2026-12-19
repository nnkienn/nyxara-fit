import { useReminders } from "@/modules/notifications/hooks/use-reminders";
import { Stack } from "expo-router";
import { useFonts } from "expo-font";
import * as WebBrowser from "expo-web-browser";
import { View } from "react-native";

// nnkienn: đóng phiên trình duyệt OAuth sạch sẽ trên cả iOS và Android sau khi quay lại app
WebBrowser.maybeCompleteAuthSession();
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LanguageProvider, LanguageSwitch, useLanguage } from "@/components/localization/language";
import { AppearanceProvider, useFitAppearance } from "@/components/ui/appearance";
import { LocalLock } from "@/modules/auth/components/local-lock";
import { fitDisplayFont, fitFonts } from "@/components/ui/typography";
import { useReduceMotion } from "@/components/a11y/system";
import { Notice } from "@/components/ui/primitives";
import { CoachThreadProvider } from "@/modules/exercises/components/exercise-questions";
import { NutritionQueueProvider } from "@/modules/journal/hooks/use-nutrition-queue";

// nnkienn: nạp font cục bộ và dùng font hệ thống trong lúc chờ
export default function Layout() {
  const [loaded] = useFonts(fitFonts);
  return <LanguageProvider><AppearanceProvider><Navigation fontFamily={loaded ? fitDisplayFont : undefined} /></AppearanceProvider></LanguageProvider>;
}

// nnkienn: dịch nhãn thanh điều hướng và hiện nút VI/EN
function Navigation({ fontFamily }: { fontFamily?: string }) {
  const { t, languageError } = useLanguage();
  const { theme, dark } = useFitAppearance();
  const { bottom } = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  return <LocalLock><NutritionQueueProvider><CoachThreadProvider><ReminderLifecycle /><View style={{ flex: 1, backgroundColor: theme.background }}><Stack screenOptions={{
    headerStyle: { backgroundColor: theme.surface },
    headerTintColor: theme.text,
    headerTitleStyle: { fontFamily },
    animation: reduceMotion ? "none" : "default",
    contentStyle: { backgroundColor: theme.background },
    statusBarStyle: dark ? "light" : "dark",
    headerBackTitle: t.back,
    headerRight: LanguageSwitch,
  }}>
    {/* nnkienn: các tab chính không chạy chuyển cảnh hoặc vuốt lùi */}
    <Stack.Screen name="index" options={{ title: t.brand, animation: "none" }} />
    <Stack.Screen name="workout" options={{ title: t.workout.title, animation: "none", headerBackVisible: false, gestureEnabled: false }} />
    <Stack.Screen name="journal" options={{ title: t.journal.title, animation: "none", headerBackVisible: false, gestureEnabled: false }} />
    <Stack.Screen name="exercise/[exerciseId]" options={{ title: t.exercise }} />
    <Stack.Screen name="notifications" options={{ title: t.settings.reminders.title }} />
    <Stack.Screen name="delete-account" options={{ title: t.security.deleteAccount }} />
    <Stack.Screen name="managed-login" options={{ title: t.security.managedLogin }} />
    <Stack.Screen name="oauth-return" options={{ title: t.login }} />
    <Stack.Screen name="+not-found" options={{ headerShown: false, gestureEnabled: false }} />
  </Stack>
    {languageError && <View style={{ padding: 12, paddingBottom: 12 + bottom }}>
      <Notice text={t.error} alert large />
    </View>}
  </View></CoachThreadProvider></NutritionQueueProvider></LocalLock>;
}

// nnkienn: chỉ nhận thao tác mở sau khi khóa ứng dụng đã sẵn sàng
function ReminderLifecycle() {
  useReminders();
  return null;
}
