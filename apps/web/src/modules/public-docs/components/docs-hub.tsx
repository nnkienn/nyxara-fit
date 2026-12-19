import Link from "next/link";
import type { ReactNode } from "react";
import { interfaceCopy, type FitIconName, type Locale } from "@nyxara-fit/shared";
import { localizedPaths, type PublicDocPage } from "@/app/localized-paths";
import { NavIcon } from "@/components/layout/nav-icon";
import { PublicShell } from "@/components/layout/public-shell";
import { DocsToc, type TocItem } from "./docs-toc";
import "../docs-hub.css";

const tabOrder: { page: PublicDocPage; icon: FitIconName }[] = [
  { page: "privacy", icon: "shield" },
  { page: "terms", icon: "document" },
  { page: "guide", icon: "book" },
  { page: "faq", icon: "help" },
];

type HighlightItem = { readonly title: string; readonly body: string };

// nnkienn: khung dùng chung cho 4 tab công khai (Quyền riêng tư, Điều khoản, Hướng dẫn, FAQ)
export function DocsHub({
  locale,
  page,
  title,
  description,
  metaPills,
  highlights,
  tocItems,
  showRightsCard = false,
  controllerName,
  contactEmail,
  children,
}: {
  locale: Locale;
  page: PublicDocPage;
  title: string;
  description: string;
  metaPills?: { label: string; tone?: "water" }[];
  highlights?: readonly HighlightItem[];
  tocItems?: TocItem[];
  showRightsCard?: boolean;
  controllerName?: string;
  contactEmail?: string;
  children: ReactNode;
}) {
  const { t } = interfaceCopy(locale);
  const hub = t.legal.hub;
  const tabLabel = (item: PublicDocPage) => {
    if (item === "privacy") return t.legal.privacy.title;
    if (item === "terms") return t.legal.terms.title;
    if (item === "guide") return t.entry.guide;
    return t.entry.faq;
  };
  const currentIndex = tabOrder.findIndex(item => item.page === page);
  const prevTab = currentIndex > 0 ? tabOrder[currentIndex - 1] : undefined;
  const nextTab = currentIndex >= 0 && currentIndex < tabOrder.length - 1 ? tabOrder[currentIndex + 1] : undefined;
  const hasToc = Boolean(tocItems && tocItems.length > 0);
  const myDataPath = locale === "en" ? "/en/account?edit=data" : "/account?edit=data";

  return <PublicShell locale={locale} page={page}>
    <div id="docs-top" className="docs-hero">
      <div className="landing-wrap docs-hero-inner">
        <nav className="docs-tabs" aria-label={hub.navLabel}>
          {tabOrder.map(({ page: tabPage, icon }) => (
            <Link
              key={tabPage}
              href={localizedPaths[tabPage][locale]}
              className="docs-tab"
              aria-current={tabPage === page ? "page" : undefined}
            >
              <span className="docs-tab-icon" aria-hidden="true"><NavIcon name={icon} /></span>
              <span className="docs-tab-label">{tabLabel(tabPage)}</span>
            </Link>
          ))}
        </nav>

        <header className="docs-header">
          {metaPills && metaPills.length > 0 && (
            <div className="docs-meta-row">
              {metaPills.map(pill => (
                <span key={pill.label} className="docs-meta-pill" data-tone={pill.tone}>{pill.label}</span>
              ))}
            </div>
          )}
          <h1>{title}</h1>
          <p className="docs-lead">{description}</p>
        </header>

        {highlights && highlights.length > 0 && (
          <div className="docs-highlights">
            {highlights.map(item => (
              <div key={item.title} className="docs-highlight-card">
                <h2>{item.title}</h2>
                <p>{item.body}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>

    <div className="landing-wrap docs-shell">
      <div className="docs-layout" data-no-toc={hasToc ? undefined : "true"}>
        {hasToc && tocItems && (
          <DocsToc
            items={tocItems}
            title={hub.tocTitle}
            mobileLabel={hub.tocMobile}
            backToTop={hub.backToTop}
          />
        )}

        <div className="docs-main">
          {children}

          {showRightsCard && (
            <section className="docs-rights-card" aria-labelledby="docs-controller-heading">
              <h2 id="docs-controller-heading">{hub.controllerTitle}</h2>
              {/* nnkienn: điền tên cá nhân bên kiểm soát dữ liệu từ biến môi trường */}
              <p>{hub.controllerBody.replace("{controller}", () => controllerName?.trim() || hub.controllerFallbackName)}</p>
              <div className="docs-rights-actions" aria-label={hub.quickActionsTitle}>
                <Link href={myDataPath} className="secondary">{hub.openMyData}</Link>
                <Link href={localizedPaths.deleteAccount[locale]} className="secondary">{hub.openDelete}</Link>
                <Link href={localizedPaths.deletionStatus[locale]} className="secondary">{hub.openDeletionStatus}</Link>
              </div>
              <div className="docs-contact-line">
                {contactEmail ? (
                  <p className="wrap-anywhere">
                    <strong>{t.legal.contact}:</strong>{" "}
                    <a className="underline" href={`mailto:${contactEmail}`}>{contactEmail}</a>
                  </p>
                ) : (
                  <p>{hub.contactFallback}</p>
                )}
              </div>
            </section>
          )}

          <nav className="docs-pager" aria-label={hub.navLabel}>
            {prevTab ? (
              <Link className="docs-pager-link" data-dir="prev" href={localizedPaths[prevTab.page][locale]}>
                <small>{hub.prevTab}</small>
                <strong>{tabLabel(prevTab.page)}</strong>
              </Link>
            ) : <span className="docs-pager-spacer" aria-hidden="true" />}
            {nextTab ? (
              <Link className="docs-pager-link" data-dir="next" href={localizedPaths[nextTab.page][locale]}>
                <small>{hub.nextTab}</small>
                <strong>{tabLabel(nextTab.page)}</strong>
              </Link>
            ) : <span className="docs-pager-spacer" aria-hidden="true" />}
          </nav>
        </div>
      </div>
    </div>
  </PublicShell>;
}
