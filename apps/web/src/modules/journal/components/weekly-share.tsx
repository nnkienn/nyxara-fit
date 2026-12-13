"use client";

import { useEffect, useRef, useState } from "react";
import { apiData } from "@nyxara-fit/shared";
import { browserApi } from "@/client/api";
import { NavIcon, Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";

// nnkienn: khởi tạo lựa chọn riêng tư mới mỗi lần mở thẻ
export function WeeklyShare({ day }: { day: string }) {
  const { t } = useFitCopy();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="secondary" aria-haspopup="dialog"
      onClick={() => { setOpen(true); dialog.current?.showModal(); }}>{t.shareWeek.open}</button>
    <dialog ref={dialog} className="fit-confirm-dialog panel" style={{ width: "min(48rem, 100% - 2rem)" }}
      aria-label={t.shareWeek.open} onClose={() => setOpen(false)}>
      {open && <ShareOptions day={day} close={() => dialog.current?.close()} />}
    </dialog>
  </>;
}

// nnkienn: chỉ gửi các dòng đã chọn, giữ tên ngoài URL và lịch sử trình duyệt
function ShareOptions({ day, close }: { day: string; close: () => void }) {
  const { t, locale } = useFitCopy();
  const copy = t.shareWeek;
  const [format, setFormat] = useState("story");
  const [show, setShow] = useState({ dates: true, workouts: true, streak: true, meals: false, name: false });
  const [name, setName] = useState("");
  const options = new URLSearchParams({ day, locale, format });
  const fields = Object.keys(show) as (keyof typeof show)[];
  for (const key of fields) {
    if (show[key]) options.set(key, key === "name" ? name.trim() : "1");
  }
  const body = options.toString();

  return <form onSubmit={event => event.preventDefault()} className="grid gap-4 sm:grid-cols-2 items-center">
    <div className="flex items-center justify-between sm:col-span-2">
      <h2>{copy.open}</h2>
      <button type="button" className="icon-button" aria-label={t.journal.cancel} onClick={close}>
        <NavIcon name="close" />
      </button>
    </div>
    <div>
      <div role="group" className="fit-report-periods mb-2" aria-label={copy.format}>
        {(["story", "square"] as const).map(size => <button key={size} type="button" className="segment-button"
          aria-pressed={format === size} onClick={() => setFormat(size)}>{copy[size]}</button>)}
      </div>
      {fields.map(key => <div key={key}><label className="check">
        <input type="checkbox" checked={show[key]} onChange={event => setShow({ ...show, [key]: event.target.checked })} />
        {copy.fields[key]}
      </label></div>)}
      {show.name && <label>{copy.name}<input autoComplete="off" maxLength={24} value={name}
        onChange={event => setName(event.target.value)} /></label>}
    </div>
    <div className="flex flex-col gap-3 items-center justify-center min-h-[calc(40dvh+60px)] sm:min-h-[calc(60dvh+60px)]">
      {show.name && !name.trim() ? <p role="status">{copy.nameHint}</p> :
        <CardPreview key={body} body={body} story={format === "story"} />}
    </div>
  </form>;
}

// nnkienn: gửi riêng loại sự kiện, không chờ mạng trong thao tác chia sẻ
async function recordShare() {
  const profile = apiData(await browserApi.GET("/profiles/me"));
  await browserApi.POST("/profiles/{profile_id}/events", {
    params: { path: { profile_id: profile.id } }, body: { kind: "card_shared" },
  });
}

// nnkienn: dùng đúng tệp đang xem trước và hủy ảnh cũ ngay khi đổi lựa chọn
function CardPreview({ body, story }: { body: string; story: boolean }) {
  const { t } = useFitCopy();
  const copy = t.shareWeek;
  const [image, setImage] = useState<{ file: File; url: string }>();
  const [shareFailed, setShareFailed] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let url: string | undefined;
    // nnkienn: chờ người dùng gõ tên xong trước khi tạo ảnh
    async function preview() {
      try {
        const request = { method: "POST", body, signal, cache: "no-store" } as const;
        let response = await fetch("/api/weekly-card", request);
        // Phiên có thể hết hạn khi báo cáo mở lâu. Dùng lại cơ chế gia hạn của web.
        if (response.status === 401 && (await browserApi.GET("/auth/session", { signal })).response.ok) {
          response = await fetch("/api/weekly-card", request);
        }
        if (response.status === 400) return setError(copy.nameHint);
        if (!response.ok || !response.headers.get("content-type")?.startsWith("image/png")) throw new Error();
        const file = new File([await response.blob()], "nyxara-fit.png", { type: "image/png" });
        if (signal.aborted) return;
        url = URL.createObjectURL(file);
        setImage({ file, url });
      } catch {
        if (!signal.aborted) setError(copy.failed);
      }
    }
    const timer = setTimeout(preview, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [attempt, body, copy]);

  if (error) return <><Notice status="alert">{error}</Notice>
    {error !== copy.nameHint && <button className="secondary" type="button"
      onClick={() => { setError(""); setAttempt(attempt + 1); }}>{t.retry}</button>}</>;
  if (!image) return <p role="status">{t.loading}</p>;

  const files = [image.file];
  const canShare = !!navigator.share && navigator.canShare?.({ files });
  return <>
    <img alt={copy.preview} src={image.url} width={1080} height={story ? 1920 : 1080}
      className="rounded-2xl max-h-[40dvh] sm:max-h-[60dvh] w-auto max-w-full object-contain" />
    {shareFailed && <Notice status="alert">{copy.failed}</Notice>}
    {canShare && !shareFailed ? <button type="button" className="button" onClick={async () => {
      try {
        await navigator.share({ files });
        void recordShare().catch(() => undefined);
      } catch (failure) {
        if (!(failure instanceof DOMException && failure.name === "AbortError")) setShareFailed(true);
      }
    }}>{copy.share}</button> : <a className="button" href={image.url} download={image.file.name}
      onClick={() => void recordShare().catch(() => undefined)}>{copy.download}</a>}
  </>;
}
