"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiData, type InboxItem, type ReminderView } from "@nyxara-fit/shared";
import { browserApi } from "@/client/api";
import { NavIcon } from "@/components/layout/nav-icon";
import { useFitCopy } from "@/i18n/copy";
import { Link } from "@/i18n/navigation";
import { notificationsRefreshEvent } from "../services/browser-push";
import "../bell.css";

const readStorageKey = "fit.inbox-read";

function readSeenIds(): Set<string> {
  try {
    const raw = localStorage.getItem(readStorageKey);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : []);
  } catch {
    return new Set();
  }
}

function writeSeenIds(ids: Set<string>) {
  try {
    localStorage.setItem(readStorageKey, JSON.stringify([...ids].slice(-40)));
  } catch {
    // Bỏ qua khi trình duyệt chặn bộ nhớ cục bộ.
  }
}

function itemHref(destination: InboxItem["destination"]): string {
  if (destination === "workout") return "/app/workout";
  if (destination === "journal_water") return "/app/journal#water-entry";
  if (destination === "journal_meal") return "/app/journal#meal-entry";
  return "/app";
}

function formatClock(iso: string, locale: string, timeZone: string): string {
  return new Intl.DateTimeFormat(locale, {
    hour: "2-digit", minute: "2-digit", timeZone,
  }).format(new Date(iso));
}

// nnkienn: nút chuông và hộp thông báo nhanh trên thanh đầu trang web
export function NotificationBell() {
  const { t, locale } = useFitCopy();
  const copy = t.settings.reminders;
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<ReminderView>();
  const [seen, setSeen] = useState<Set<string>>(() => new Set());
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const next = apiData(await browserApi.GET("/me/notification-preferences", { signal }));
      if (!signal?.aborted) setView(next);
    } catch {
      // Giữ trạng thái hiện tại khi ngoại tuyến hoặc chưa hoàn tất hồ sơ.
    }
  }, []);

  useEffect(() => {
    setSeen(readSeenIds());
    const controller = new AbortController();
    void load(controller.signal);
    const refresh = () => void load();
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    window.addEventListener(notificationsRefreshEvent, refresh);
    return () => {
      controller.abort();
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
      window.removeEventListener(notificationsRefreshEvent, refresh);
    };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    void load();
    function dismiss(event: Event) {
      if (event.target instanceof Node && !wrapRef.current?.contains(event.target)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      buttonRef.current?.focus({ preventScroll: true });
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, load]);

  const items = view?.inbox ?? [];
  const unreadItems = items.filter(item => !seen.has(item.id));
  const unreadCount = unreadItems.length;

  function markRead(id?: string) {
    const next = new Set(seen);
    if (id) next.add(id);
    else items.forEach(item => next.add(item.id));
    setSeen(next);
    writeSeenIds(next);
  }

  const ariaLabel = unreadCount > 0
    ? `${copy.bellLabel} · ${copy.bellUnread.replace("{count}", String(unreadCount))}`
    : copy.bellLabel;

  return <div ref={wrapRef} className="fit-bell-wrap">
    <button ref={buttonRef} type="button" className="secondary icon-button fit-bell-button"
      aria-label={ariaLabel} aria-haspopup="dialog" aria-expanded={open}
      onClick={() => setOpen(current => !current)}>
      <NavIcon name="bell" />
      {unreadCount > 0 && <span className="fit-bell-badge" aria-hidden="true">
        {unreadCount > 9 ? "9+" : unreadCount}
      </span>}
    </button>

    {open && <section className="fit-bell-popover" role="dialog" aria-label={copy.inboxTitle}>
      <header className="fit-bell-head">
        <h2>{copy.inboxTitle}</h2>
        {unreadCount > 0 && <button type="button" className="fit-bell-mark-read" onClick={() => markRead()}>
          {copy.inboxMarkRead}
        </button>}
      </header>

      {view && (!view.enabled || !view.this_device) && <div className="fit-bell-push-bar">
        <span>{copy.inboxPushOff}</span>
        <Link href="/account?edit=notifications" onClick={() => setOpen(false)}>
          {copy.inboxPushEnable}
        </Link>
      </div>}

      {items.length > 0 ? <div className="fit-bell-list">
        {items.map(item => {
          const unread = !seen.has(item.id);
          const tone = item.kind === "workout" ? "workout"
            : item.missing === "water" ? "water" : "meal";
          const icon = item.kind === "workout" ? "workout"
            : item.missing === "water" ? "water" : "meal";
          const cta = item.destination === "workout" ? copy.inboxActionWorkout
            : item.destination === "journal_water" ? copy.inboxActionWater : copy.inboxActionMeal;
          const timeText = item.at && view
            ? copy.inboxScheduled.replace("{time}", formatClock(item.at, locale, view.timezone))
            : null;
          return <Link key={item.id} href={itemHref(item.destination)} className="fit-bell-item"
            data-unread={unread || undefined} onClick={() => { markRead(item.id); setOpen(false); }}>
            <span className="fit-bell-item-icon" data-tone={tone} aria-hidden="true">
              <NavIcon name={icon} />
            </span>
            <span className="fit-bell-item-body">
              <span className="fit-bell-item-top">
                <strong>{item.title}</strong>
                {unread && <span className="fit-bell-unread-dot" aria-hidden="true" />}
              </span>
              <p>{item.body}</p>
              <span className="fit-bell-item-meta">
                <span className="fit-bell-chip" data-due={item.due || undefined}>
                  {item.due ? copy.inboxDue : timeText ?? ""}
                </span>
                <span className="fit-bell-cta">{cta}<NavIcon name="forward" /></span>
              </span>
            </span>
          </Link>;
        })}
      </div> : <div className="fit-bell-empty">
        <span className="fit-bell-empty-icon" aria-hidden="true"><NavIcon name="check" /></span>
        <strong>{copy.inboxEmpty}</strong>
        <p>{copy.inboxEmptyHint}</p>
      </div>}

      <Link className="fit-bell-footer" href="/account?edit=notifications" onClick={() => setOpen(false)}>
        <span>{copy.inboxSettings}</span>
        <NavIcon name="forward" />
      </Link>
    </section>}
  </div>;
}
