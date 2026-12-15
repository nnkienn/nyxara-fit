import { interfaceCopy, type Locale } from "@nyxara-fit/shared";
import { localizedAlternates, localizedPaths } from "@/app/localized-paths";
import { LanguageSwitch } from "@/components/layout/language-switch";

type Page = "privacy" | "terms";

// nnkienn: công bố đúng URL theo ngôn ngữ khi đã cấu hình tên miền
export function legalMetadata(page: Page, locale: Locale) {
  const alternates = localizedAlternates(page, locale);
  return {
    title: interfaceCopy(locale).t.legal[page].title, alternates,
    robots: { index: !!alternates, follow: !!alternates },
  };
}

// nnkienn: hai văn bản công khai dùng chung bố cục và địa chỉ liên hệ của web
export function LegalDocument({ page, locale }: { page: Page; locale: Locale }) {
  const { t } = interfaceCopy(locale);
  const document = t.legal[page];
  const other = page === "privacy" ? "terms" : "privacy";
  const email = process.env.FIT_CONTACT_EMAIL?.trim();
  return <main className="landing">
    <article className="landing-wrap public-guide">
      <nav className="public-guide-bar">
        <a className="landing-text-link" href={localizedPaths.home[locale]}>{t.brand}</a>
        <LanguageSwitch paths={localizedPaths[page]} full />
      </nav>
      <header>
        <p className="public-guide-meta">{t.legal.effective} · {t.legal.version}</p>
        <h1>{document.title}</h1>
      </header>
      <nav className="public-guide-toc" aria-label={document.title}>
        <ol>
          {document.sections.map(({ title }, index) => <li key={title}>
            <a href={`#muc-${index + 1}`}>{title}</a>
          </li>)}
        </ol>
      </nav>
      <div className="public-guide-body">
        {document.sections.map(({ title, body }, index) => <section id={`muc-${index + 1}`} key={title}>
          <h2><span aria-hidden="true">{index + 1}</span>{title}</h2>
          <p>{body}</p>
        </section>)}
      </div>
      <footer className="public-guide-foot">
        {email && <p className="wrap-anywhere">{t.legal.contact} · <a className="underline" href={`mailto:${email}`}>{email}</a></p>}
        <a className="landing-text-link" href={localizedPaths[other][locale]}>{t.legal[other].title}</a>
      </footer>
    </article>
  </main>;
}
