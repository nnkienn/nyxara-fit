"use client";

import { useEffect, useState } from "react";
import { apiData } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";

// nnkienn: bật hoặc tắt thẻ gần bữa theo tuỳ chọn của hồ sơ
export function RescuePreference() {
  const { t } = useFitCopy();
  const [enabled, setEnabled] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setError("");
    void browserApi.GET("/meals/rescue", { signal }).then(apiData).then(result => {
      if (!signal.aborted) setEnabled(result.preferences.enabled);
    }).catch(failure => { if (!signal.aborted) setError(errorText(failure, t.error, t.offline)); });
    return () => controller.abort();
  }, [attempt, t.error, t.offline]);

  // nnkienn: chỉ đổi công tắc khi backend đã lưu
  async function save(value: boolean) {
    setError("");
    setBusy(true);
    try {
      setEnabled(apiData(await browserApi.PUT("/meals/rescue/preferences", { body: { enabled: value } })).enabled);
    } catch (failure) {
      setError(errorText(failure, t.error, t.offline));
    } finally {
      setBusy(false);
    }
  }

  return <div className="fit-setting-row">
    <label className="check">
      <input type="checkbox" role="switch" checked={enabled ?? false} disabled={enabled === undefined || busy}
        onChange={event => { void save(event.target.checked); }} />
      {t.nutrition.rescue}
    </label>
    {error && <><Notice status="alert">{error}</Notice><button className="secondary" onClick={() => setAttempt(value => value + 1)}>{t.retry}</button></>}
    {enabled === undefined && !error && <span role="status">{t.loading}</span>}
  </div>;
}
