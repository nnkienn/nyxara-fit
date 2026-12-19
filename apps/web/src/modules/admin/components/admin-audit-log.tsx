"use client";

import { useEffect, useState } from "react";
import { apiData, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Loading, Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";

type AuditPage = components["schemas"]["AdminAuditPage"];
const PAGE_SIZE = 20;

// nnkienn: hiển thị nhật ký thao tác quản trị phân trang mới nhất trước
export function AdminAuditLog({ refreshKey }: { refreshKey: number }) {
  const { t, locale } = useFitCopy();
  const copy = t.admin.privacy;
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<AuditPage | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setOffset(0);
  }, [refreshKey]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setError("");
    void browserApi.GET("/admin/privacy/audit-events", {
      params: { query: { limit: PAGE_SIZE, offset } },
      signal,
    })
      .then(apiData)
      .then((data) => { if (!signal.aborted) setPage(data); })
      .catch((failure) => { if (!signal.aborted) setError(errorText(failure, t.error)); });
    return () => controller.abort();
  }, [offset, refreshKey, t.error]);

  const from = page && page.total > 0 ? page.offset + 1 : 0;
  const to = page ? Math.min(page.offset + page.items.length, page.total) : 0;
  const summary = page
    ? copy.auditPage
      .replace("{from}", String(from))
      .replace("{to}", String(to))
      .replace("{total}", String(page.total))
    : "";

  return <section className="panel flow">
    <h2>{copy.auditTitle}</h2>
    <p className="muted">{copy.auditIntro}</p>
    {error && <Notice status="alert">{error}</Notice>}
    {page === null ? !error && <Loading /> : !page.items.length ? <p>{copy.auditEmpty}</p> : <>
      <div className="overflow-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[var(--fit-border)]">
              <th className="p-2">{copy.auditTime}</th>
              <th className="p-2">{copy.auditActor}</th>
              <th className="p-2">{copy.auditRole}</th>
              <th className="p-2">{copy.auditAction}</th>
              <th className="p-2">{copy.auditTarget}</th>
            </tr>
          </thead>
          <tbody>
            {page.items.map((item) => (
              <tr key={item.id} className="border-b border-[var(--fit-border)]">
                <td className="p-2 whitespace-nowrap text-sm">
                  {new Intl.DateTimeFormat(locale, {
                    dateStyle: "short",
                    timeStyle: "medium",
                  }).format(new Date(item.occurred_at))}
                </td>
                <td className="p-2 font-mono text-xs break-all">{item.actor_user_id}</td>
                <td className="p-2 whitespace-nowrap">{copy.roles[item.actor_role]}</td>
                <td className="p-2 whitespace-nowrap">{copy.actions[item.action]}</td>
                <td className="p-2 font-mono text-xs break-all">
                  {item.target_kind}: {item.target_id}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="muted text-sm">{summary}</span>
        <div className="actions">
          <button
            className="secondary"
            type="button"
            disabled={offset === 0}
            onClick={() => setOffset((current) => Math.max(0, current - PAGE_SIZE))}
          >
            {copy.prevPage}
          </button>
          <button
            className="secondary"
            type="button"
            disabled={offset + PAGE_SIZE >= page.total}
            onClick={() => setOffset((current) => current + PAGE_SIZE)}
          >
            {copy.nextPage}
          </button>
        </div>
      </div>
    </>}
  </section>;
}
