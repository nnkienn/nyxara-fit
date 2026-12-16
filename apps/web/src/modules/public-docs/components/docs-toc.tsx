"use client";

import { useEffect, useRef, useState } from "react";
import { NavIcon } from "@/components/layout/nav-icon";

export type TocItem = { id: string; title: string };

// nnkienn: theo dõi mục đang đọc trên desktop và thu gọn thành hộp chọn nhanh trên di động
export function DocsToc({ items, title, mobileLabel, backToTop }: {
  items: TocItem[];
  title: string;
  mobileLabel: string;
  backToTop: string;
}) {
  const [activeId, setActiveId] = useState(items[0]?.id ?? "");
  const mobileDetails = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    if (!items.length || typeof IntersectionObserver === "undefined") return;
    const targets = items.map(item => document.getElementById(item.id)).filter((el): el is HTMLElement => Boolean(el));
    if (!targets.length) return;
    const observer = new IntersectionObserver(entries => {
      const visible = entries.filter(entry => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible[0]?.target.id) setActiveId(visible[0].target.id);
    }, { rootMargin: "-10% 0px -65% 0px", threshold: 0 });
    for (const el of targets) observer.observe(el);
    return () => observer.disconnect();
  }, [items]);

  function renderLinks(closeMobile = false) {
    return <ol className="docs-toc-list">
      {items.map((item, index) => (
        <li key={item.id}>
          <a
            className="docs-toc-link"
            href={`#${item.id}`}
            aria-current={activeId === item.id ? "location" : undefined}
            onClick={() => {
              setActiveId(item.id);
              if (closeMobile && mobileDetails.current) mobileDetails.current.open = false;
            }}
          >
            <span className="docs-toc-num" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
            <span>{item.title}</span>
          </a>
        </li>
      ))}
    </ol>;
  }

  return <>
    <aside className="docs-toc-desktop" aria-label={title}>
      <p className="docs-toc-title">{title}</p>
      {renderLinks(false)}
      <a className="docs-toc-top" href="#docs-top">
        <NavIcon name="up" />
        <span>{backToTop}</span>
      </a>
    </aside>
    <details className="docs-toc-mobile" ref={mobileDetails}>
      <summary>
        <span>{mobileLabel}</span>
        <NavIcon name="chevronDown" />
      </summary>
      <nav aria-label={title}>
        {renderLinks(true)}
      </nav>
    </details>
  </>;
}
