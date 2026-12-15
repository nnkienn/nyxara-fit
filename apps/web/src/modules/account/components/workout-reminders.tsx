"use client";

import { useEffect, useState } from "react";
import { apiData, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { NavIcon, Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";

// nnkienn: đăng ký nhắc tập theo trình duyệt, chỉ hỏi quyền khi người dùng bấm bật
export function WorkoutReminders({ profileId }: { profileId: string }) {
  const { t } = useFitCopy();
  const copy = t.settings;
  const storageKey = `nyxara-fit.push.${profileId}`;
  const [settings, setSettings] = useState<components["schemas"]["PushSettingsResponse"]>();
  const [id, setId] = useState<string>();
  const [supported, setSupported] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setError("");
    setSupported(process.env.NODE_ENV === "production" && "PushManager" in window && "Notification" in window && "serviceWorker" in navigator);
    void browserApi.GET("/push-subscriptions", { signal }).then(apiData).then(result => {
      if (signal.aborted) return;
      const local = localStorage.getItem(storageKey);
      setId(result.subscriptions.find(subscription => subscription.id === local)?.id);
      setSettings(result);
    }).catch((failure: unknown) => {
      if (!signal.aborted) setError(errorText(failure, t.error));
    });
    return () => controller.abort();
  }, [attempt, storageKey, t.error]);

  // nnkienn: lấy khóa do trình duyệt tạo và lưu ID của đăng ký do máy chủ cấp
  async function toggle() {
    if (busy || !supported) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (!id && await Notification.requestPermission() !== "granted") {
        setError(copy.remindersBlocked);
        return;
      }
      const registration = await navigator.serviceWorker.getRegistration();
      if (id) {
        apiData(await browserApi.DELETE("/push-subscriptions/{subscription_id}", { params: { path: { subscription_id: id } } }));
        setId(undefined);
        localStorage.removeItem(storageKey);
        setMessage(copy.remindersOff);
      } else if (settings?.public_key && registration?.active) {
        const subscription = await registration.pushManager.getSubscription() ?? await registration.pushManager.subscribe({
          userVisibleOnly: true, applicationServerKey: settings.public_key,
        });
        const keys = subscription.toJSON().keys;
        if (!keys?.p256dh || !keys.auth) throw new Error(t.error);
        const saved = apiData(await browserApi.PUT("/push-subscriptions", {
          body: { endpoint: subscription.endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } },
        }));
        setId(saved.id);
        localStorage.setItem(storageKey, saved.id);
        setMessage(copy.remindersOn);
      } else setError(copy.remindersUnsupported);
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  return <section className="fit-setting-group" aria-labelledby="fit-settings-reminders">
    <h2 id="fit-settings-reminders">{copy.reminders}</h2>
    <div className="fit-setting-card" aria-busy={busy}>
      <div className="fit-setting-card-head">
        <span className="fit-setting-icon" data-tone="water" aria-hidden="true"><NavIcon name="history" /></span>
        <div>
          <strong>{copy.reminders}</strong>
          <p>{copy.remindersHint}</p>
        </div>
      </div>
      {!settings && !error && <p role="status" className="muted">{t.loading}</p>}
      {settings && !settings.public_key && <span className="fit-setting-status-pill">{copy.remindersUnconfigured}</span>}
      {settings?.public_key && !supported && <span className="fit-setting-status-pill">{copy.remindersUnsupported}</span>}
      {settings && supported && (settings.public_key || id) && <div className="fit-billing-actions">
        <button className={id ? "secondary" : "button"} type="button" disabled={busy} onClick={toggle}>
          {id ? copy.remindersDisable : copy.remindersEnable}
        </button>
      </div>}
      {message && <Notice>{message}</Notice>}
      {error && <Notice status="alert">{error}</Notice>}
      {error && !settings && <button className="secondary" onClick={() => setAttempt(current => current + 1)}>{t.retry}</button>}
    </div>
  </section>;
}
