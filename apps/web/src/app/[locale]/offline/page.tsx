import type { Metadata } from "next";
import { Link } from "@/i18n/navigation";
import { interfaceCopy } from "@nyxara-fit/shared";
import { type LocaleParams, routeLocale } from "@/i18n/routing";
import { Shell } from "@/components/layout/shell";

// nnkienn: nội dung offline theo ngôn ngữ đã mở
export async function generateMetadata(props: LocaleParams): Promise<Metadata> {
  const { t } = interfaceCopy(await routeLocale(props));
  return { title: t.offline, robots: { index: false } };
}

// nnkienn: trang offline không giữ hồ sơ hay lộ trình riêng tư trong cache
export default async function Offline(props: LocaleParams) {
  const { t } = interfaceCopy(await routeLocale(props));
  return <Shell screen="offline"><section className="panel narrow flow">
    <h1>{t.offline}</h1><p>{t.offlineBody}</p><Link className="button" href="/app">{t.retry}</Link>
  </section></Shell>;
}
