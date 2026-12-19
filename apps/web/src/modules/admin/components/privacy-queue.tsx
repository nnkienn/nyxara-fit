"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { apiData, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Loading, Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";

type PrivacyRequest = components["schemas"]["PrivacyRequestView"];
type Channel = components["schemas"]["PrivacyRequestCreateInput"]["channel"];
type Kind = components["schemas"]["PrivacyRequestCreateInput"]["kind"];
type Status = PrivacyRequest["status"];

const CHANNELS: Channel[] = ["email", "in_app", "other"];
const KINDS: Kind[] = [
  "access", "correction", "deletion", "withdrawal",
  "restriction", "objection", "complaint", "other",
];
const STATUSES: Status[] = ["open", "waiting_identity", "in_progress", "done", "rejected"];

// nnkienn: định dạng thời điểm theo ngôn ngữ hiện tại cho bảng quản trị quyền riêng tư
function formatTimestamp(value: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(value));
}

// nnkienn: hàng chờ yêu cầu quyền riêng tư (lọc, tạo mới, cập nhật trạng thái và xem cờ hạn từ backend)
export function PrivacyQueue({ onAuditChanged }: { onAuditChanged: () => void }) {
  const { t, locale } = useFitCopy();
  const copy = t.admin.privacy;
  const [filter, setFilter] = useState<Status | "">("");
  const [requests, setRequests] = useState<PrivacyRequest[] | null>(null);
  const [channel, setChannel] = useState<Channel>("email");
  const [kind, setKind] = useState<Kind>("access");
  const [profileId, setProfileId] = useState("");
  const [identityVerified, setIdentityVerified] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // nnkienn: tải danh sách yêu cầu theo bộ lọc trạng thái từ backend
  const load = useCallback(async (statusFilter: Status | "", signal?: AbortSignal) => {
    setError("");
    try {
      const list = apiData(await browserApi.GET("/admin/privacy/requests", {
        params: { query: statusFilter ? { status: statusFilter } : undefined },
        signal,
      }));
      if (!signal?.aborted) setRequests(list);
    } catch (failure) {
      if (!signal?.aborted) setError(errorText(failure, t.error));
    }
  }, [t.error]);

  useEffect(() => {
    const controller = new AbortController();
    void load(filter, controller.signal);
    return () => controller.abort();
  }, [filter, load]);

  // nnkienn: tạo yêu cầu mới không có trường ghi chú tự do
  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const trimmedProfile = profileId.trim();
      apiData(await browserApi.POST("/admin/privacy/requests", {
        body: {
          channel,
          kind,
          profile_id: trimmedProfile || null,
          identity_verified: identityVerified,
        },
      }));
      setProfileId("");
      setIdentityVerified(false);
      setNotice(copy.created);
      await load(filter);
      onAuditChanged();
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  // nnkienn: cập nhật trạng thái và dấu xác minh danh tính cho từng yêu cầu
  async function handleUpdate(
    requestId: string,
    nextStatus: Status,
    nextVerified: boolean,
  ) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      apiData(await browserApi.PATCH("/admin/privacy/requests/{request_id}", {
        params: { path: { request_id: requestId } },
        body: { status: nextStatus, identity_verified: nextVerified },
      }));
      setNotice(copy.updated);
      await load(filter);
      onAuditChanged();
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel flow">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2>{copy.queueTitle}</h2>
      <label className="flex items-center gap-2">
        <span>{copy.filterStatus}</span>
        <select value={filter} onChange={(e) => setFilter(e.target.value as Status | "")}>
          <option value="">{copy.filterAll}</option>
          {STATUSES.map((item) => <option key={item} value={item}>{copy.statuses[item]}</option>)}
        </select>
      </label>
    </div>
    <p className="muted">{copy.deadlineNote}</p>
    {error && <Notice status="alert">{error}</Notice>}
    {notice && <Notice>{notice}</Notice>}

    <form onSubmit={handleCreate} className="flow border border-[var(--fit-border)] rounded-xl p-4">
      <h3>{copy.createTitle}</h3>
      <div className="grid gap-3 md:grid-cols-3">
        <label className="flow">
          <span>{copy.channel}</span>
          <select value={channel} onChange={(e) => setChannel(e.target.value as Channel)}>
            {CHANNELS.map((item) => <option key={item} value={item}>{copy.channels[item]}</option>)}
          </select>
        </label>
        <label className="flow">
          <span>{copy.kind}</span>
          <select value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
            {KINDS.map((item) => <option key={item} value={item}>{copy.kinds[item]}</option>)}
          </select>
        </label>
        <label className="flow">
          <span>{copy.profileId}</span>
          <input
            type="text"
            value={profileId}
            placeholder={copy.profileIdPlaceholder}
            onChange={(e) => setProfileId(e.target.value)}
          />
        </label>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={identityVerified}
            onChange={(e) => setIdentityVerified(e.target.checked)}
          />
          <span>{copy.identityVerified}</span>
        </label>
        <button className="button" type="submit" disabled={busy}>{copy.createSubmit}</button>
      </div>
    </form>

    {requests === null ? <Loading /> : !requests.length ? <p>{copy.emptyQueue}</p> : (
      <div className="overflow-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[var(--fit-border)]">
              <th className="p-2">{copy.kind}</th>
              <th className="p-2">{copy.channel}</th>
              <th className="p-2">{copy.profileId}</th>
              <th className="p-2">{copy.respondBy}</th>
              <th className="p-2">{copy.completeBy}</th>
              <th className="p-2">{copy.status}</th>
            </tr>
          </thead>
          <tbody>
            {requests.map((item) => (
              <PrivacyRequestRow
                key={item.id}
                item={item}
                busy={busy}
                locale={locale}
                onSave={handleUpdate}
              />
            ))}
          </tbody>
        </table>
      </div>
    )}
  </section>;
}

// nnkienn: từng dòng yêu cầu kèm cờ quá hạn từ backend và bộ chọn cập nhật tại chỗ
function PrivacyRequestRow({
  item,
  busy,
  locale,
  onSave,
}: {
  item: PrivacyRequest;
  busy: boolean;
  locale: string;
  onSave: (requestId: string, status: Status, verified: boolean) => Promise<void>;
}) {
  const { t } = useFitCopy();
  const copy = t.admin.privacy;
  const [status, setStatus] = useState<Status>(item.status);
  const [verified, setVerified] = useState(item.identity_verified);

  useEffect(() => {
    setStatus(item.status);
    setVerified(item.identity_verified);
  }, [item.status, item.identity_verified]);

  const changed = status !== item.status || verified !== item.identity_verified;

  return <tr className="border-b border-[var(--fit-border)] align-top">
    <td className="p-2">
      <div className="font-semibold">{copy.kinds[item.kind]}</div>
      <div className="muted text-sm">{copy.receivedAt}: {formatTimestamp(item.received_at, locale)}</div>
      {item.overdue && <span className="inline-block mt-1 px-2 py-0.5 text-xs font-semibold rounded bg-red-100 text-red-900">
        {copy.overdue}
      </span>}
      {!item.overdue && item.due_soon && <span className="inline-block mt-1 px-2 py-0.5 text-xs font-semibold rounded bg-amber-100 text-amber-900">
        {copy.dueSoon}
      </span>}
    </td>
    <td className="p-2 whitespace-nowrap">{copy.channels[item.channel]}</td>
    <td className="p-2 font-mono text-xs break-all">{item.profile_id ?? copy.noProfile}</td>
    <td className="p-2 whitespace-nowrap text-sm">{formatTimestamp(item.respond_by, locale)}</td>
    <td className="p-2 whitespace-nowrap text-sm">
      <div>{formatTimestamp(item.complete_by, locale)}</div>
      {item.closed_at && <div className="muted">{copy.closedAt}: {formatTimestamp(item.closed_at, locale)}</div>}
    </td>
    <td className="p-2">
      <div className="flex flex-col gap-2 min-w-44">
        <select
          aria-label={copy.status}
          value={status}
          disabled={busy}
          onChange={(e) => setStatus(e.target.value as Status)}
        >
          {STATUSES.map((opt) => <option key={opt} value={opt}>{copy.statuses[opt]}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={verified}
            disabled={busy}
            onChange={(e) => setVerified(e.target.checked)}
          />
          <span>{verified ? copy.identityVerified : copy.identityPending}</span>
        </label>
        <button
          className="secondary"
          type="button"
          disabled={busy || !changed}
          onClick={() => void onSave(item.id, status, verified)}
        >
          {copy.updateStatus}
        </button>
      </div>
    </td>
  </tr>;
}
