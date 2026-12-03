import type { Metadata } from "next";
import Link from "next/link";
import { standard as t } from "@nyxara-fit/shared";
import { Shell } from "@/components/layout/shell";

export const metadata: Metadata = { title: t.offline, robots: { index: false } };

// nnkienn: trang offline không giữ hồ sơ hay lộ trình riêng tư trong cache
export default function Offline() {
  return <Shell><section className="panel flow">
    <h1>{t.offline}</h1><p>{t.offlineBody}</p><Link className="button" href="/app">{t.retry}</Link>
  </section></Shell>;
}
