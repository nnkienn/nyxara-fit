"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { apiData, interfaceCopy, managedQrToken, readManagedQr, type Locale } from "@nyxara-fit/shared";
import { localizedPaths } from "@/app/localized-paths";
import { AppearanceControl } from "@/components/layout/appearance-control";
import { LanguageSwitch } from "@/components/layout/language-switch";
import { browserApi, errorText } from "@/client/api";
import { Notice, Shell } from "@/components/layout/shell";

// nnkienn: đọc QR từ camera ngay trong trình duyệt và tắt camera khi đóng bước quét
function QrCamera({ onRead, onError }: { onRead: (value: string) => void; onError: () => void }) {
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const preview = video.current;
    if (!preview) return;
    let canceled = false;
    let stream: MediaStream | undefined;
    let timer: number | undefined;

    // nnkienn: giới hạn kích thước khung và chỉ chạy một lượt giải mã mỗi lần
    async function scanCamera(preview: HTMLVideoElement) {
      const camera = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      if (canceled) {
        camera.getTracks().forEach(track => track.stop());
        return;
      }
      stream = camera;
      preview.srcObject = camera;
      await preview.play();
      if (canceled) return;
      const { prepareZXingModule, readBarcodes } = await import("zxing-wasm/reader");
      const wasm = new URL("zxing-wasm/reader/zxing_reader.wasm", import.meta.url);
      prepareZXingModule({ overrides: { locateFile: () => wasm.href } });
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error();

      // nnkienn: dừng đọc khi đã có mã hoặc người dùng quay lại nhập tay
      async function scanFrame() {
        if (canceled || !context) return;
        if (preview.videoWidth && preview.readyState >= 2) {
          const scale = Math.min(1, 640 / Math.max(preview.videoWidth, preview.videoHeight));
          canvas.width = Math.max(1, Math.round(preview.videoWidth * scale));
          canvas.height = Math.max(1, Math.round(preview.videoHeight * scale));
          context.drawImage(preview, 0, 0, canvas.width, canvas.height);
          const [code] = await readBarcodes(context.getImageData(0, 0, canvas.width, canvas.height), {
            formats: ["QRCode"], maxNumberOfSymbols: 1,
          });
          if (canceled) return;
          if (code?.text) { onRead(code.text); return; }
        }
        timer = window.setTimeout(() => { void scanFrame().catch(onFailure); }, 220);
      }

      await scanFrame();
    }

    // nnkienn: xử lý lỗi camera hoặc bộ đọc trong lúc màn quét vẫn còn mở
    function onFailure() {
      if (!canceled) onError();
    }

    void scanCamera(preview).catch(onFailure);
    return () => {
      canceled = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach(track => track.stop());
      preview.srcObject = null;
    };
  }, [onError, onRead]);

  return <video ref={video} className="fit-qr-preview" autoPlay muted playsInline aria-hidden="true" />;
}

// nnkienn: đăng nhập hồ sơ trên web bằng mã do người quản lý tạo
export default function ManagedLogin({ locale = "vi" }: { locale?: Locale }) {
  const { t } = interfaceCopy(locale);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [token, setToken] = useState<string>();
  const [scan, setScan] = useState(false);
  useEffect(() => {
    const hash = window.location.hash;
    if (!new URLSearchParams(hash.slice(1)).has("code")) return;
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    const code = managedQrToken(hash);
    if (code) setToken(code);
    else setError(t.security.scanInvalid);
  }, [t.security.scanInvalid]);

  // nnkienn: dùng cùng bước xác nhận cho mã quét từ camera và mã mở bằng liên kết
  const acceptQr = useCallback((value: string) => {
    const code = readManagedQr(value);
    setScan(false);
    if (code) setToken(code);
    else setError(t.security.scanInvalid);
  }, [t.security.scanInvalid]);

  // nnkienn: quay lại tùy chọn mã sáu số khi camera không mở được
  const failScan = useCallback(() => {
    setScan(false);
    setError(t.security.scanDenied);
  }, [t.security.scanDenied]);

  // nnkienn: gửi mã một lần và về hồ sơ sau khi máy chủ cấp cookie
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = token ?? String(new FormData(event.currentTarget).get("code")).trim();
    setBusy(true);
    setError("");
    try {
      apiData(await browserApi.POST("/auth/managed-login", { body: { code } }));
      window.location.replace("/app");
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  return <Shell actions={<><AppearanceControl compact /><LanguageSwitch paths={localizedPaths.managed} /></>}><section className="panel narrow flow simple-mode">
    <h1>{t.security.managedLogin}</h1>
    {scan ? <>
      <p role="status">{t.security.scanHelp}</p>
      <QrCamera onRead={acceptQr} onError={failScan} />
      <button type="button" className="secondary" onClick={() => setScan(false)}>{t.security.cancel}</button>
    </> : <>
      {error && <Notice status="alert">{error}</Notice>}
      {!token && <button type="button" className="secondary" disabled={busy} onClick={() => { setError(""); setScan(true); }}>
        {t.security.scanQr}
      </button>}
      <form method="post" className="flow" onSubmit={submit}>
        {token ? <p>{t.security.useQr}</p> : <label>{t.security.managedCode}<input name="code" inputMode="numeric"
          autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required /></label>}
        <button className="button" disabled={busy}>{busy ? t.loading : t.login}</button>
      </form>
      {token ? <button className="secondary" disabled={busy} onClick={() => { setToken(undefined); setError(""); }}>
        {t.security.managedCode}
      </button> : <Link className="text-button" href={localizedPaths.login[locale]}>{t.back}</Link>}
    </>}
  </section></Shell>;
}
