"use client";

import { useState, type FormEvent } from "react";
import { apiData, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";

type ConsentEvidence = components["schemas"]["ConsentEvidence"];

// nnkienn: khối tra bằng chứng đồng ý theo email hoặc profile_id, không hiển thị dữ liệu sức khoẻ
export function ConsentLookup({ onAuditChanged }: { onAuditChanged: () => void }) {
  const { t, locale } = useFitCopy();
  const copy = t.admin.privacy;
  const [email, setEmail] = useState("");
  const [profileId, setProfileId] = useState("");
  const [result, setResult] = useState<ConsentEvidence | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // nnkienn: gửi yêu cầu tra cứu qua POST body để tránh email lọt vào nhật ký URL
  async function handleLookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanEmail = email.trim();
    const cleanProfile = profileId.trim();
    if (!cleanEmail && !cleanProfile) {
      setError(copy.lookupNeedInput);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const data = apiData(await browserApi.POST("/admin/privacy/consents/lookup", {
        body: {
          email: cleanEmail || null,
          profile_id: cleanProfile || null,
        },
      }));
      setResult(data);
      onAuditChanged();
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel flow">
    <h2>{copy.consentTitle}</h2>
    <p className="muted">{copy.consentIntro}</p>
    {error && <Notice status="alert">{error}</Notice>}
    <form onSubmit={handleLookup} className="flow">
      <div className="grid gap-3 md:grid-cols-2">
        <label className="flow">
          <span>{copy.emailLabel}</span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="off"
          />
        </label>
        <label className="flow">
          <span>{copy.lookupProfileLabel}</span>
          <input
            type="text"
            value={profileId}
            placeholder={copy.profileIdPlaceholder}
            onChange={(e) => setProfileId(e.target.value)}
            autoComplete="off"
          />
        </label>
      </div>
      <div>
        <button className="button" type="submit" disabled={busy}>{copy.lookupSubmit}</button>
      </div>
    </form>

    {result && <div className="flow border border-[var(--fit-border)] rounded-xl p-4">
      <dl className="grid gap-3 sm:grid-cols-2">
        <div>
          <dt className="muted text-sm">{copy.accountStatus}</dt>
          <dd className="font-semibold">{copy.accountStatuses[result.account_status]}</dd>
        </div>
        <div>
          <dt className="muted text-sm">{copy.lookupProfileLabel}</dt>
          <dd className="font-mono text-xs break-all">{result.profile_id ?? copy.noProfile}</dd>
        </div>
      </dl>
      {!result.events.length ? <p>{copy.noConsentEvents}</p> : (
        <div className="overflow-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--fit-border)]">
                <th className="p-2">{copy.consentTime}</th>
                <th className="p-2">{copy.consentKind}</th>
                <th className="p-2">{copy.consentAction}</th>
                <th className="p-2">{copy.consentVersion}</th>
              </tr>
            </thead>
            <tbody>
              {result.events.map((ev) => (
                <tr key={ev.id} className="border-b border-[var(--fit-border)]">
                  <td className="p-2 whitespace-nowrap text-sm">
                    {new Intl.DateTimeFormat(locale, {
                      dateStyle: "short",
                      timeStyle: "medium",
                    }).format(new Date(ev.occurred_at))}
                  </td>
                  <td className="p-2">{copy.consentKinds[ev.kind]}</td>
                  <td className="p-2">{copy.consentActions[ev.action]}</td>
                  <td className="p-2 font-mono text-xs break-all">{ev.version}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>}
  </section>;
}
