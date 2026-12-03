import type { Metadata } from "next";
import Link from "next/link";
import { interfaceCopy, type Locale } from "@nyxara-fit/shared";
import { PublicShell } from "@/components/layout/public-shell";
import { localizedAlternates, localizedPaths } from "@/app/localized-paths";

// nnkienn: mô tả và URL hướng dẫn khớp với nội dung từng ngôn ngữ
export function guideMetadata(locale: Locale): Metadata {
  const { t } = interfaceCopy(locale);
  const alternates = localizedAlternates("guide", locale);
  return {
    title: t.entry.gettingStarted.title,
    description: t.entry.gettingStarted.description,
    alternates,
    robots: { index: Boolean(alternates), follow: Boolean(alternates) },
  };
}

// nnkienn: hướng dẫn công khai có thể đọc trước khi tạo hoặc mở tài khoản
export function GettingStarted({ locale }: { locale: Locale }) {
  const { t } = interfaceCopy(locale);
  const copy = t.entry.gettingStarted;
  const nutrition = t.entry.nutrition;
  return <PublicShell locale={locale} page="guide">
    <article className="landing-wrap public-guide">
      <header><h1>{copy.title}</h1><p>{copy.description}</p></header>
      <section id="calo-va-khau-phan">
        <h2>{nutrition.guideTitle}</h2>
        <p>{nutrition.guideBody}</p>
        <a className="landing-text-link" href="https://www.fda.gov/food/nutrition-facts-label/calories-nutrition-facts-label">
          {nutrition.source}
        </a>
      </section>
      {copy.sections.map(({ title, body }) => <section key={title}><h2>{title}</h2><p>{body}</p></section>)}
      <div className="actions">
        <Link href={localizedPaths.register[locale]} className="button">{t.register}</Link>
        <Link href={localizedPaths.home[locale]} className="secondary">{t.entry.home}</Link>
      </div>
    </article>
  </PublicShell>;
}
