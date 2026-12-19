import type { Metadata } from "next";
import { interfaceCopy, type Locale } from "@nyxara-fit/shared";
import { localizedAlternates } from "@/app/localized-paths";
import { DocsHub } from "@/modules/public-docs/components/docs-hub";
import type { TocItem } from "@/modules/public-docs/components/docs-toc";

type Page = "privacy" | "terms";

// nnkienn: công bố đúng URL theo ngôn ngữ khi đã cấu hình tên miền
export function legalMetadata(page: Page, locale: Locale): Metadata {
  const { t } = interfaceCopy(locale);
  const alternates = localizedAlternates(page, locale);
  return {
    title: t.legal[page].title,
    description: t.legal[page].subtitle,
    alternates,
    robots: { index: Boolean(alternates), follow: Boolean(alternates) },
  };
}

// nnkienn: hai văn bản pháp lý công khai dùng chung khung 4 tab, bảng đối chiếu dữ liệu và công cụ quyền riêng tư
export function LegalDocument({ page, locale }: { page: Page; locale: Locale }) {
  const { t } = interfaceCopy(locale);
  const document = t.legal[page];
  // nnkienn: đọc tên bên kiểm soát và email liên hệ từ môi trường máy chủ web
  const controllerName = process.env.FIT_CONTROLLER_NAME?.trim() || t.legal.hub.controllerFallbackName;
  const email = process.env.FIT_CONTACT_EMAIL?.trim();
  const isPrivacy = page === "privacy";

  const tocItems: TocItem[] = [
    ...(isPrivacy ? [
      { id: "bang-du-lieu", title: t.legal.privacy.dataTable.title },
      { id: "quyen-thiet-bi", title: t.legal.privacy.permissionsTable.title },
    ] : []),
    ...document.sections.map(({ title }, index) => ({ id: `muc-${index + 1}`, title })),
  ];

  const metaPills = [
    { label: `${t.legal.effective} · ${t.legal.version}` },
    { label: t.legal.hub.ageBadge, tone: "water" as const },
    ...(isPrivacy ? [{ label: t.legal.hub.lawBadge }] : []),
  ];

  return <DocsHub
    locale={locale}
    page={page}
    title={document.title}
    description={document.subtitle}
    metaPills={metaPills}
    highlights={document.highlights}
    tocItems={tocItems}
    showRightsCard
    controllerName={controllerName}
    contactEmail={email}
  >
    {isPrivacy && <>
      <section id="bang-du-lieu" className="docs-table-card" aria-labelledby="bang-du-lieu-title">
        <header>
          <h2 id="bang-du-lieu-title">{t.legal.privacy.dataTable.title}</h2>
          <p>{t.legal.privacy.dataTable.subtitle}</p>
        </header>
        <table className="docs-table">
          <thead>
            <tr>
              <th scope="col">{t.legal.privacy.dataTable.columns.category}</th>
              <th scope="col">{t.legal.privacy.dataTable.columns.data}</th>
              <th scope="col">{t.legal.privacy.dataTable.columns.purpose}</th>
              <th scope="col">{t.legal.privacy.dataTable.columns.retention}</th>
            </tr>
          </thead>
          <tbody>
            {t.legal.privacy.dataTable.rows.map(row => (
              <tr key={row.category}>
                <td data-label={t.legal.privacy.dataTable.columns.category}>{row.category}</td>
                <td data-label={t.legal.privacy.dataTable.columns.data}>{row.data}</td>
                <td data-label={t.legal.privacy.dataTable.columns.purpose}>{row.purpose}</td>
                <td data-label={t.legal.privacy.dataTable.columns.retention}>{row.retention}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section id="quyen-thiet-bi" className="docs-table-card" aria-labelledby="quyen-thiet-bi-title">
        <header>
          <h2 id="quyen-thiet-bi-title">{t.legal.privacy.permissionsTable.title}</h2>
          <p>{t.legal.privacy.permissionsTable.subtitle}</p>
        </header>
        <table className="docs-table">
          <thead>
            <tr>
              <th scope="col">{t.legal.privacy.permissionsTable.columns.permission}</th>
              <th scope="col">{t.legal.privacy.permissionsTable.columns.purpose}</th>
              <th scope="col">{t.legal.privacy.permissionsTable.columns.control}</th>
            </tr>
          </thead>
          <tbody>
            {t.legal.privacy.permissionsTable.rows.map(row => (
              <tr key={row.permission}>
                <td data-label={t.legal.privacy.permissionsTable.columns.permission}>{row.permission}</td>
                <td data-label={t.legal.privacy.permissionsTable.columns.purpose}>{row.purpose}</td>
                <td data-label={t.legal.privacy.permissionsTable.columns.control}>{row.control}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>}

    <article className="docs-article">
      {document.sections.map(({ title, body }, index) => (
        <section id={`muc-${index + 1}`} className="docs-section" key={title}>
          <div className="docs-section-head">
            <span className="docs-section-badge" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
            <h2>{title}</h2>
          </div>
          <p>{body.replaceAll("{controller}", controllerName)}</p>
        </section>
      ))}
    </article>
  </DocsHub>;
}
