import { useEffect, useState } from "react";
import { Linking } from "react-native";
import { apiData, type components, type Locale } from "@nyxara-fit/shared";
import { apiUrl, publicApi } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { Notice, useFitStyles } from "@/components/ui/primitives";
import { Text } from "@/components/ui/typography";

export type PublicDocKey = "privacy" | "terms" | "guide" | "faq";
type PublicUrls = components["schemas"]["PublicUrlsByLocale"];

let cachedUrls: PublicUrls | undefined;
let pendingFetch: Promise<PublicUrls | undefined> | undefined;

// nnkienn: lưu bộ liên kết công khai nhận từ hồ sơ backend để dùng chung mọi màn
export function setPublicUrls(urls: PublicUrls | undefined) {
  if (urls) cachedUrls = urls;
}

// nnkienn: tải danh sách liên kết công khai một lần từ backend và lưu đệm theo tiến trình
export async function loadPublicUrls(): Promise<PublicUrls | undefined> {
  if (cachedUrls) return cachedUrls;
  if (!apiUrl) return undefined;
  pendingFetch ??= publicApi.GET("/profiles/public-urls").then(apiData).then(urls => {
    cachedUrls = urls;
    return urls;
  }).catch(() => undefined).finally(() => { pendingFetch = undefined; });
  return pendingFetch;
}

// nnkienn: đồng bộ liên kết công khai từ hồ sơ hoặc tải từ endpoint công khai của backend
export function usePublicUrls(initial?: PublicUrls) {
  const [urls, setUrls] = useState<PublicUrls | undefined>(() => initial ?? cachedUrls);
  useEffect(() => {
    if (initial) {
      cachedUrls = initial;
      setUrls(initial);
      return;
    }
    if (cachedUrls) {
      setUrls(cachedUrls);
      return;
    }
    let active = true;
    void loadPublicUrls().then(next => { if (active && next) setUrls(next); });
    return () => { active = false; };
  }, [initial]);
  return urls;
}

// nnkienn: đọc đúng đường dẫn công khai theo ngôn ngữ từ bản đồ URL do backend cung cấp
export function publicDocUrl(page: PublicDocKey, locale: Locale, urls?: PublicUrls): string | null {
  const map = urls ?? cachedUrls;
  return map?.[locale]?.[page] ?? null;
}

// nnkienn: trang pháp lý do backend cung cấp theo ngôn ngữ, mở ngoài ứng dụng
export function LegalLinks({ simple, urls }: { simple: boolean; urls?: PublicUrls }) {
  const { t, locale } = useLanguage();
  const styles = useFitStyles();
  const [failed, setFailed] = useState(false);
  const docUrls = usePublicUrls(urls);
  if (!apiUrl || !docUrls) return null;
  return <>
    {(["privacy", "terms"] as const).map(page => <Text key={page} accessibilityRole="link"
      style={[simple ? styles.simpleBody : styles.body, { textDecorationLine: "underline", paddingVertical: 12 }]}
      onPress={() => {
        const url = publicDocUrl(page, locale, docUrls);
        if (!url) return;
        setFailed(false);
        void Linking.openURL(url).catch(() => setFailed(true));
      }}>{t.legal[page].title}</Text>)}
    {failed && <Notice alert large={simple} text={t.error} />}
  </>;
}
