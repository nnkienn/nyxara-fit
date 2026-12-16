import type { Metadata } from "next";
import { interfaceCopy, type Locale } from "@nyxara-fit/shared";
import { localizedAlternates } from "@/app/localized-paths";
import { DocsHub } from "../components/docs-hub";
import { FaqExplorer } from "../components/faq-explorer";

// nnkienn: metadata cho trang Câu hỏi thường gặp công khai
export function faqMetadata(locale: Locale): Metadata {
  const { t } = interfaceCopy(locale);
  const alternates = localizedAlternates("faq", locale);
  return {
    title: t.entry.faqHub.title,
    description: t.entry.faqHub.description,
    alternates,
    robots: { index: Boolean(alternates), follow: Boolean(alternates) },
  };
}

// nnkienn: trang Câu hỏi thường gặp dùng chung khung 4 tab công khai
export function FaqPageContent({ locale }: { locale: Locale }) {
  const { t } = interfaceCopy(locale);
  const copy = t.entry.faqHub;
  const email = process.env.FIT_CONTACT_EMAIL?.trim();
  const faqSchema = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: copy.items.map(item => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  }).replace(/</g, "\\u003c");

  return <DocsHub
    locale={locale}
    page="faq"
    title={copy.title}
    description={copy.description}
    metaPills={[{ label: t.legal.hub.ageBadge, tone: "water" }]}
    showRightsCard
    contactEmail={email}
  >
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: faqSchema }} />
    <FaqExplorer locale={locale} />
  </DocsHub>;
}
