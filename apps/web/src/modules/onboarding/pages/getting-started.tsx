import type { Metadata } from "next";
import Link from "next/link";
import { interfaceCopy,type Locale } from "@nyxara-fit/shared";
import { PublicEntryLink,PublicShell } from "@/components/layout/public-shell";
import { localizedAlternates,localizedPaths } from "@/app/localized-paths";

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
  const steps = [
    { id: "calo-va-khau-phan", title: nutrition.guideTitle, body: nutrition.guideBody, source: nutrition.source },
    ...copy.sections.map(({ title, body }, index) => ({ id: `buoc-${index + 2}`, title, body, source: "" })),
  ];
  return <PublicShell locale={locale} page="guide">
    <article className="landing-wrap public-guide">
      <header>
        <h1>{copy.title}</h1>
        <p>{copy.description}</p>
      </header>
      <nav className="public-guide-toc" aria-label={copy.title}>
        <ol>
          {steps.map(step => <li key={step.id}><a href={`#${step.id}`}>{step.title}</a></li>)}
        </ol>
      </nav>
      <div className="public-guide-body">
        {steps.map((step, index) => <section id={step.id} key={step.id}>
          <h2><span aria-hidden="true">{index + 1}</span>{step.title}</h2>
          <p>{step.body}</p>
          {step.source && <a className="landing-text-link" href="https://www.fda.gov/food/nutrition-facts-label/calories-nutrition-facts-label">
            {step.source}
          </a>}
        </section>)}
      </div>
      <div className="actions">
        <PublicEntryLink locale={locale} label={t.register} />
        <Link href={localizedPaths.home[locale]} className="secondary">{t.entry.home}</Link>
      </div>
    </article>
  </PublicShell>;
}
