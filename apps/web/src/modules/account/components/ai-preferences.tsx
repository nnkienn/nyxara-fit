"use client";

import { useCallback, useEffect, useState } from "react";
import { apiData, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";

// nnkienn: hiển thị nhà cung cấp và chỉ gửi lựa chọn theo phiên bản thông báo đã đọc
export function AIPreferences() {
  const { t } = useFitCopy();
  const [preference, setPreference] = useState<components["schemas"]["AIPreference"]>();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  // nnkienn: tải lựa chọn và phiên bản mới để người dùng đọc lại khi cần
  const load = useCallback(async (signal?: AbortSignal) => {
    setError("");
    setPreference(undefined);
    try {
      const result = apiData(await browserApi.GET("/profiles/me/ai-preferences", { signal }));
      if (!signal?.aborted) setPreference(result);
    } catch (failure) {
      if (!signal?.aborted) setError(errorText(failure, t.error));
    }
  }, [t.error]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  // nnkienn: lưu khi người dùng chủ động chọn và cập nhật từ phản hồi API
  async function save(allowed: boolean) {
    if (!preference?.notice || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      setPreference(apiData(await browserApi.PUT("/profiles/me/ai-preferences", {
        body: { notice: preference.notice, allowed },
      })));
      setMessage(t.settings.aiSaved);
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  return <section className="fit-setting-group" aria-labelledby="fit-settings-ai">
    <h2 id="fit-settings-ai">{t.settings.ai}</h2>
    <div className="panel flow fit-setting-detail" aria-busy={busy}>
      {preference?.provider && preference.notice ? <>
        <p>{t.settings.aiNotice.replace("{provider}", () => preference.provider ?? "")}</p>
        <p className="muted">{preference.allowed === true ? t.settings.aiAllow
          : preference.allowed === false ? t.settings.aiLocal : t.settings.aiUnselected}</p>
        <div className="actions">
          <button className="secondary" type="button" disabled={busy || preference.allowed === false || !!error} onClick={() => save(false)}>{t.settings.aiLocal}</button>
          <button className="secondary" type="button" disabled={busy || preference.allowed === true || !!error} onClick={() => save(true)}>{t.settings.aiAllow}</button>
        </div>
      </> : !error && <p role="status">{preference ? t.settings.aiUnavailable : t.loading}</p>}
      {message && <Notice>{message}</Notice>}
      {error && <><Notice status="alert">{error}</Notice><button className="secondary" type="button" onClick={() => load()}>{t.retry}</button></>}
    </div>
  </section>;
}
