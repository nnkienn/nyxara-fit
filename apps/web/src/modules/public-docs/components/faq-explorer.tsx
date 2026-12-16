"use client";

import Link from "next/link";
import { useId, useMemo, useState } from "react";
import { interfaceCopy, type Locale } from "@nyxara-fit/shared";
import { localizedPaths } from "@/app/localized-paths";
import { NavIcon } from "@/components/layout/nav-icon";
import { filterFaqItems, type FaqCategoryKey } from "../faq-filter";

const categoryOrder: FaqCategoryKey[] = ["start", "training", "privacy", "family", "app"];

// nnkienn: tìm kiếm tức thì không phân biệt dấu, lọc theo nhóm chủ đề và mở/thu gọn toàn bộ câu hỏi
export function FaqExplorer({ locale }: { locale: Locale }) {
  const { t } = interfaceCopy(locale);
  const copy = t.entry.faqHub;
  const searchId = useId();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<"all" | FaqCategoryKey>("all");
  const [openIds, setOpenIds] = useState<string[]>(() => [copy.items[0]?.id ?? ""]);

  const filtered = useMemo(
    () => filterFaqItems(copy.items, category, query),
    [copy.items, category, query],
  );

  const allVisibleOpen = filtered.length > 0 && filtered.every(item => openIds.includes(item.id));

  function toggleItem(id: string, isOpen: boolean) {
    setOpenIds(current => {
      if (isOpen) return current.includes(id) ? current : [...current, id];
      return current.filter(item => item !== id);
    });
  }

  function toggleAllVisible() {
    if (allVisibleOpen) {
      const visibleSet = new Set(filtered.map(item => item.id));
      setOpenIds(current => current.filter(id => !visibleSet.has(id)));
      return;
    }
    setOpenIds(current => Array.from(new Set([...current, ...filtered.map(item => item.id)])));
  }

  function resolveLink(linkPage: string): string | undefined {
    if (linkPage === "privacy") return localizedPaths.privacy[locale];
    if (linkPage === "terms") return localizedPaths.terms[locale];
    if (linkPage === "guide") return localizedPaths.guide[locale];
    if (linkPage === "delete") return localizedPaths.deleteAccount[locale];
    if (linkPage === "deletionStatus") return localizedPaths.deletionStatus[locale];
    return undefined;
  }

  return <>
    <section className="faq-controls" aria-label={copy.searchLabel}>
      <div className="faq-search-group">
        <label htmlFor={searchId}>{copy.searchLabel}</label>
        <div className="faq-search-box">
          <span className="faq-search-icon" aria-hidden="true"><NavIcon name="search" /></span>
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder={copy.searchPlaceholder}
            autoComplete="off"
          />
          {query && (
            <button
              type="button"
              className="faq-search-clear"
              aria-label={copy.clearSearch}
              onClick={() => setQuery("")}
            >
              <NavIcon name="close" />
            </button>
          )}
        </div>
      </div>

      <div className="faq-chips" role="group" aria-label={copy.title}>
        <button
          type="button"
          className="faq-chip"
          aria-pressed={category === "all"}
          onClick={() => setCategory("all")}
        >
          {copy.allCategories}
        </button>
        {categoryOrder.map(key => (
          <button
            key={key}
            type="button"
            className="faq-chip"
            aria-pressed={category === key}
            onClick={() => setCategory(key)}
          >
            {copy.categories[key]}
          </button>
        ))}
      </div>
    </section>

    <div className="faq-toolbar">
      <p className="faq-count" role="status" aria-live="polite">
        {copy.resultCount
          .replace("{shown}", String(filtered.length))
          .replace("{total}", String(copy.items.length))}
      </p>
      {filtered.length > 0 && (
        <button type="button" className="faq-toggle-all" onClick={toggleAllVisible}>
          {allVisibleOpen ? copy.collapseAll : copy.expandAll}
        </button>
      )}
    </div>

    {filtered.length === 0 ? (
      <section className="faq-empty" role="status">
        <h2>{copy.emptyTitle}</h2>
        <p>{copy.emptyBody}</p>
        <button
          type="button"
          className="secondary"
          onClick={() => {
            setQuery("");
            setCategory("all");
          }}
        >
          {copy.resetFilter}
        </button>
      </section>
    ) : (
      <div className="faq-list">
        {filtered.map(item => {
          const href = resolveLink(item.linkPage);
          const isOpen = openIds.includes(item.id);
          return (
            <details
              key={item.id}
              id={item.id}
              className="faq-item"
              open={isOpen}
              onToggle={event => toggleItem(item.id, event.currentTarget.open)}
            >
              <summary>
                <span>{item.question}</span>
                <NavIcon name="chevronDown" />
              </summary>
              <div className="faq-answer">
                <p>{item.answer}</p>
                {href && item.linkLabel && (
                  <Link href={href} className="landing-text-link">{item.linkLabel}</Link>
                )}
              </div>
            </details>
          );
        })}
      </div>
    )}
  </>;
}
