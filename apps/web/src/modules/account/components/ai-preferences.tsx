"use client";

import { useCallback, useEffect, useState } from "react";
import { apiData, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { NavIcon, Notice } from "@/components/layout/shell";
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
    <div className="fit-setting-card" aria-busy={busy}>
      {preference?.provider && preference.notice ? <>
        <div className="fit-setting-card-head">
          <span className="fit-setting-icon" aria-hidden="true"><NavIcon name="coach" /></span>
          <div>
            <strong>{t.settings.ai}</strong>
            <p>{t.settings.aiNotice.replace("{provider}", () => preference.provider ?? "")}</p>
          </div>
        </div>
        <span className="fit-setting-status-pill" data-on={preference.allowed === true || undefined}>
          {preference.allowed === true ? t.settings.aiAllow
            : preference.allowed === false ? t.settings.aiLocal : t.settings.aiUnselected}
        </span>
        <div className="fit-ai-choices">
          <button className="fit-ai-choice" type="button" aria-pressed={preference.allowed === false}
            disabled={busy || preference.allowed === false || !!error} onClick={() => save(false)}>
            {preference.allowed === false && <NavIcon name="check" />}
            <span>{t.settings.aiLocal}</span>
          </button>
          <button className="fit-ai-choice" type="button" aria-pressed={preference.allowed === true}
            disabled={busy || preference.allowed === true || !!error} onClick={() => save(true)}>
            {preference.allowed === true && <NavIcon name="check" />}
            <span>{t.settings.aiAllow}</span>
          </button>
        </div>
      </> : !error && <div className="fit-setting-card-head">
        <span className="fit-setting-icon" aria-hidden="true"><NavIcon name="coach" /></span>
        <div>
          <strong>{t.settings.ai}</strong>
          <p role="status">{preference ? t.settings.aiUnavailable : t.loading}</p>
        </div>
      </div>}
      {message && <Notice>{message}</Notice>}
      {error && <><Notice status="alert">{error}</Notice><button className="secondary" type="button" onClick={() => load()}>{t.retry}</button></>}
    </div>
  </section>;
}
