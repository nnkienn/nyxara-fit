import type { Metadata } from "next";
import Link from "next/link";
import { interfaceCopy, type Locale } from "@nyxara-fit/shared";
import { PublicEntryLink } from "@/components/layout/public-shell";
import { localizedAlternates, localizedPaths } from "@/app/localized-paths";
import { DocsHub } from "@/modules/public-docs/components/docs-hub";
import type { TocItem } from "@/modules/public-docs/components/docs-toc";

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

// nnkienn: hướng dẫn sử dụng đầy đủ dùng chung khung 4 tab công khai
export function GettingStarted({ locale }: { locale: Locale }) {
  const { t } = interfaceCopy(locale);
  const copy = t.entry.gettingStarted;
  const nutrition = t.entry.nutrition;
  const steps = [
    {
      id: "calo-va-khau-phan",
      title: nutrition.guideTitle,
      body: nutrition.guideBody,
      tip: "",
      source: nutrition.source,
    },
    ...copy.sections.map(({ title, body, tip }, index) => ({
      id: `buoc-${index + 2}`,
      title,
      body,
      tip,
      source: "",
    })),
  ];

  const tocItems: TocItem[] = [
    { id: "che-do-hien-thi", title: copy.modeCompare.title },
    ...steps.map(step => ({ id: step.id, title: step.title })),
  ];

  return <DocsHub
    locale={locale}
    page="guide"
    title={copy.title}
    description={copy.description}
    metaPills={[{ label: t.legal.hub.ageBadge, tone: "water" }]}
    tocItems={tocItems}
  >
    <section className="docs-callout" data-tone="danger" aria-labelledby="guide-safety-title">
      <h2 id="guide-safety-title">{copy.safetyCallout.title}</h2>
      <p>{copy.safetyCallout.body}</p>
    </section>

    <section id="che-do-hien-thi" className="docs-table-card" aria-labelledby="mode-compare-title">
      <header>
        <h2 id="mode-compare-title">{copy.modeCompare.title}</h2>
        <p>{copy.modeCompare.subtitle}</p>
      </header>
      <div className="docs-compare-grid">
        <div className="docs-compare-card">
          <h3>{copy.modeCompare.standardTitle}</h3>
          <ul>
            {copy.modeCompare.standardPoints.map(point => <li key={point}>{point}</li>)}
          </ul>
        </div>
        <div className="docs-compare-card">
          <h3>{copy.modeCompare.simpleTitle}</h3>
          <ul>
            {copy.modeCompare.simplePoints.map(point => <li key={point}>{point}</li>)}
          </ul>
        </div>
      </div>
    </section>

    <article className="docs-article">
      {steps.map((step, index) => (
        <section id={step.id} className="docs-section" key={step.id}>
          <div className="docs-section-head">
            <span className="docs-section-badge" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
            <h2>{step.title}</h2>
          </div>
          <p>{step.body}</p>
          {step.tip && <div className="docs-tip">{step.tip}</div>}
          {step.source && (
            <a
              className="landing-text-link"
              href="https://www.fda.gov/food/nutrition-facts-label/calories-nutrition-facts-label"
              target="_blank"
              rel="noopener noreferrer"
            >
              {step.source}
            </a>
          )}
        </section>
      ))}
    </article>

    <div className="actions">
      <PublicEntryLink locale={locale} label={t.register} />
      <Link href={localizedPaths.faq[locale]} className="secondary">{t.entry.faq}</Link>
      <Link href={localizedPaths.home[locale]} className="secondary">{t.entry.home}</Link>
    </div>
  </DocsHub>;
}
