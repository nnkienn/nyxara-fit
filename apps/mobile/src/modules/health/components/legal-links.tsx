import { useState } from "react";
import { Linking } from "react-native";
import type { Locale } from "@nyxara-fit/shared";
import { apiUrl } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { Notice, useFitStyles } from "@/components/ui/primitives";
import { Text } from "@/components/ui/typography";

export type PublicDocKey = "privacy" | "terms" | "guide" | "faq";

const docPaths: Record<PublicDocKey, Record<Locale, string>> = {
  privacy: { vi: "/privacy", en: "/en/privacy" },
  terms: { vi: "/terms", en: "/en/terms" },
  guide: { vi: "/huong-dan-bat-dau", en: "/en/getting-started" },
  faq: { vi: "/cau-hoi-thuong-gap", en: "/en/faq" },
};

// nnkienn: ghép đúng đường dẫn công khai theo ngôn ngữ trên cùng tên miền HTTPS với API
export function publicDocUrl(page: PublicDocKey, locale: Locale): string | null {
  if (!apiUrl) return null;
  return new URL(apiUrl).origin + docPaths[page][locale];
}

// nnkienn: trang pháp lý cùng tên miền HTTPS với API, mở ngoài ứng dụng
export function LegalLinks({ simple }: { simple: boolean }) {
  const { t, locale } = useLanguage();
  const styles = useFitStyles();
  const [failed, setFailed] = useState(false);
  if (!apiUrl) return null;
  return <>
    {(["privacy", "terms"] as const).map(page => <Text key={page} accessibilityRole="link"
      style={[simple ? styles.simpleBody : styles.body, { textDecorationLine: "underline", paddingVertical: 12 }]}
      onPress={() => {
        const url = publicDocUrl(page, locale);
        if (!url) return;
        setFailed(false);
        void Linking.openURL(url).catch(() => setFailed(true));
      }}>{t.legal[page].title}</Text>)}
    {failed && <Notice alert large={simple} text={t.error} />}
  </>;
}
