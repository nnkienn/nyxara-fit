import { useState } from "react";
import { Linking } from "react-native";
import { apiUrl } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { Notice, useFitStyles } from "@/components/ui/primitives";
import { Text } from "@/components/ui/typography";

// nnkienn: trang pháp lý cùng tên miền HTTPS với API, mở ngoài ứng dụng
export function LegalLinks({ simple }: { simple: boolean }) {
  const { t, locale } = useLanguage();
  const styles = useFitStyles();
  const [failed, setFailed] = useState(false);
  if (!apiUrl) return null;
  const origin = new URL(apiUrl).origin;
  return <>
    {(["privacy", "terms"] as const).map(page => <Text key={page} accessibilityRole="link"
      style={[simple ? styles.simpleBody : styles.body, { textDecorationLine: "underline", paddingVertical: 12 }]}
      onPress={() => {
        setFailed(false);
        void Linking.openURL(origin + (locale === "en" ? "/en/" : "/") + page).catch(() => setFailed(true));
      }}>{t.legal[page].title}</Text>)}
    {failed && <Notice alert large={simple} text={t.error} />}
  </>;
}
