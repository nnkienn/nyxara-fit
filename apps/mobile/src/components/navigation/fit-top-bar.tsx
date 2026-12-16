import { router } from "expo-router";
import { View } from "react-native";
import { useLanguage } from "@/components/localization/language";
import { useFitAppearance } from "@/components/ui/appearance";
import { Button, ButtonSurface, Icon, useFitStyles } from "@/components/ui/primitives";
import { fitDisplayFont, Text } from "@/components/ui/typography";
import { FitMascotIdle } from "@/modules/health/components/fit-mascot-activity";
import { NotificationBell } from "@/modules/notifications/components/notification-bell";

// nnkienn: giữ nhận diện và lối vào cài đặt trên ba màn chính
export function FitTopBar({ simple = false, onSettings }: { simple?: boolean; onSettings?: () => void }) {
  const { t, easy } = useLanguage();
  const { theme } = useFitAppearance();
  const styles = useFitStyles();
  const open = onSettings ?? (() => router.navigate({ pathname: "/", params: { view: "settings" } }));
  return <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
    <View style={{ flexDirection: "row", alignItems: "center", flexShrink: 1, gap: 6 }}>
      <FitMascotIdle size={26} />
      <Text style={{ fontFamily: fitDisplayFont, fontWeight: "700", fontSize: 18, flexShrink: 1 }}>{t.brand}</Text>
    </View>
    {simple ? <Button title={easy.settings} large variant="secondary" style={{ maxWidth: "60%" }} onPress={open} />
      : <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <NotificationBell />
        <ButtonSurface accessibilityLabel={easy.settings} onPress={open} style={styles.iconButton}>
          <Icon name="account" color={theme.text} />
        </ButtonSurface>
      </View>}
  </View>;
}
