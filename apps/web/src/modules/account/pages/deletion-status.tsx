"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { apiData, type components } from "@nyxara-fit/shared";
import { localizedPaths } from "@/app/localized-paths";
import { browserApi, errorText } from "@/client/api";
import { AppearanceControl } from "@/components/layout/appearance-control";
import { LanguageSwitch } from "@/components/layout/language-switch";
import { Notice, Shell } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { Link } from "@/i18n/navigation";

type DeletionStatusData = components["schemas"]["DeletionStatus"];

// nnkienn: trang tra cứu công khai trạng thái yêu cầu xóa dữ liệu theo mã xác nhận của Meta
export default function DeletionStatusPage() {
  const { t, locale } = useFitCopy();
  const params = useSearchParams();
  const code = params.get("code")?.trim() ?? "";
  const [data, setData] = useState<DeletionStatusData>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(Boolean(code));
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });

  useEffect(() => {
    if (!code) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError("");
    void browserApi.GET("/auth/oauth/deletion-status/{code}", {
      params: { path: { code } },
      signal: controller.signal,
    }).then((response) => {
      if (!controller.signal.aborted) setData(apiData(response));
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted) setError(errorText(failure, t.security.deletionStatusMissing));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [code, t.security.deletionStatusMissing]);

  return <div className="auth-page">
    <Shell actions={<><AppearanceControl compact /><LanguageSwitch paths={localizedPaths.deletionStatus} /></>}>
      <section className="auth-shell">
        <div className="auth-card">
          <div className="auth-heading">
            <h1>{t.security.deletionStatusTitle}</h1>
          </div>
          {!code && <Notice status="alert">{t.security.deletionStatusMissing}</Notice>}
          {loading && <Notice>{t.loading}</Notice>}
          {error && <Notice status="alert">{error}</Notice>}
          {data && <>
            <Notice>
              {data.status === "completed" ? t.security.deletionStatusCompleted : t.security.deletionStatusNotFound}
            </Notice>
            <p><strong>{t.security.deletionStatusCode}:</strong> <code>{data.confirmation_code}</code></p>
            <p><strong>{t.security.deletionStatusTime}:</strong>{" "}
              <time dateTime={data.completed_at}>{dateTime.format(new Date(data.completed_at))}</time>
            </p>
          </>}
          <div className="auth-links">
            <Link className="text-button" href="/">{t.back}</Link>
          </div>
        </div>
      </section>
    </Shell>
  </div>;
}
