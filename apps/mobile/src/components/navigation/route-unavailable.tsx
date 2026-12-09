import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLanguage } from "@/components/localization/language";
import { Button, Notice, Screen, useFitStyles } from "@/components/ui/primitives";

// nnkienn: đưa người dùng về Hôm nay khi không mở được đường dẫn
export function RouteUnavailable({ safeTop = false }: { safeTop?: boolean }) {
  const { t, easy } = useLanguage();
  const styles = useFitStyles();
  return <SafeAreaView edges={safeTop ? ["top"] : []} style={[styles.background, { flex: 1 }]}>
    <Screen>
      <Notice text={t.notFound} large />
      <Button title={easy.done} large onPress={() => router.dismissTo("/")} />
    </Screen>
  </SafeAreaView>;
}
