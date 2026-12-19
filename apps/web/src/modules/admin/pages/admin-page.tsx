"use client";

import { useConfirmation } from "@/components/layout/confirm-dialog";
import { useFitCopy } from "@/i18n/copy";
import { Link, useRouter } from "@/i18n/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { apiData, FitApiError, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Loading, Notice, Shell } from "@/components/layout/shell";

type Video = components["schemas"]["VideoReview"];
type AdminSection = components["schemas"]["SessionEntry"]["admin_sections"][number];

// nnkienn: quản trị nội dung theo admin_sections từ backend, liên kết sang /admin/privacy khi có quyền
export default function AdminPage() {
  const { requestConfirmation, confirmation } = useConfirmation();
  const { t } = useFitCopy();
  const copy = t.admin;
  const router = useRouter();
  const [sections, setSections] = useState<AdminSection[] | null>(null);
  const [usage, setUsage] = useState<components["schemas"]["AIMetric"][]>();
  const [metrics, setMetrics] = useState<components["schemas"]["ProductMetrics"]>();
  const [videos, setVideos] = useState<Video[]>();
  const [selected, setSelected] = useState<Video>();
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const hasContent = Boolean(sections?.includes("content"));
  const hasPrivacy = Boolean(sections?.includes("privacy"));

  // nnkienn: kiểm khu quản trị được phép từ /auth/session trước khi tải dữ liệu nội dung
  async function load() {
    setBusy(true);
    setError("");
    try {
      const entry = apiData(await browserApi.GET("/auth/session"));
      if (entry.destination === "/account/security") {
        router.replace(entry.destination);
        return;
      }
      if (!entry.admin_sections.length) {
        setSections([]);
        setError(copy.forbidden);
        return;
      }
      setSections(entry.admin_sections);
      if (entry.admin_sections.includes("content")) {
        const q = query.trim() || undefined;
        setVideos(apiData(await browserApi.GET("/admin/videos", { params: { query: { q } } })));
        setMetrics(apiData(await browserApi.GET("/admin/metrics")));
        setUsage(apiData(await browserApi.GET("/admin/ai-usage")));
      }
    } catch (failure) {
      if (failure instanceof FitApiError && failure.status === 401) router.replace("/login");
      else setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { void load(); }, []);

  // nnkienn: gửi từ khóa lọc danh mục video về backend thay vì lọc trên client
  useEffect(() => {
    if (!hasContent) return;
    const controller = new AbortController();
    const { signal } = controller;
    const q = query.trim() || undefined;
    void browserApi.GET("/admin/videos", { params: { query: { q } }, signal })
      .then(apiData).then(list => { if (!signal.aborted) setVideos(list); })
      .catch(failure => {
        if (!signal.aborted) setError(errorText(failure, t.error));
      });
    return () => controller.abort();
  }, [hasContent, query, t.error]);

  // nnkienn: yêu cầu lưu duyệt hoặc gỡ duyệt trên máy chủ
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const action = submitter?.getAttribute("value");
    const approve = action !== "unpublish" && action !== "save";
    const url = String(new FormData(event.currentTarget).get("video_url") ?? "").trim();
    if (action === "unpublish" && !await requestConfirmation(copy.confirmUnpublish, copy.unpublish, true)) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const updated = apiData(await browserApi.PUT("/admin/videos/{exercise_id}", {
        params: { path: { exercise_id: selected.id } },
        body: { video_url: action === "unpublish" ? selected.video_url ?? "" : url, approved: approve },
      }));
      setVideos((items) => items?.map((item) => item.id === updated.id ? updated : item));
      setSelected(updated);
      setNotice(copy.saved);
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  // nnkienn: thu hồi phiên quản trị trước khi về trang công khai
  async function logout() {
    setBusy(true);
    setError("");
    try {
      apiData(await browserApi.POST("/auth/logout"));
      router.replace("/");
    } catch (failure) {
      setError(errorText(failure, t.error));
      setBusy(false);
    }
  }

  return <Shell actions={sections && sections.length > 0 && <>
    {hasPrivacy && <Link className="secondary" href="/admin/privacy">{copy.openPrivacy}</Link>}
    <Link className="secondary" href="/account/security">{t.security.title}</Link>
    <button className="secondary" disabled={busy} onClick={logout}>{t.logout}</button>
  </>}>
    <div className="flow">
      <header className="flow admin-intro"><h1>{copy.title}</h1><p>{copy.intro}</p></header>
      {error && <Notice status="alert">{error}</Notice>}
      {notice && <Notice>{notice}</Notice>}
      {sections === null && !error && <Loading />}
      {!hasContent && !hasPrivacy && error && <button className="secondary" onClick={load}>{t.retry}</button>}
      {hasPrivacy && !hasContent && <section className="panel flow">
        <p>{copy.privacyOnlyHint}</p>
        <Link className="button" href="/admin/privacy">{copy.openPrivacy}</Link>
      </section>}
      {hasContent && !videos && (error ? <button className="secondary" onClick={load}>{t.retry}</button> : <Loading />)}
      {hasContent && usage && <AIUsage data={usage} />}
      {hasContent && metrics && <MetricsTable data={metrics} />}
      {hasContent && videos && !usage && error && <button className="secondary" onClick={load}>{t.retry}</button>}
      {hasContent && videos && <div className="admin-grid">
        <section className="panel flow">
          <h2>{copy.all}</h2>
          <label className="flow">{copy.search}<input className="admin-search" type="search" value={query}
            onChange={(event) => setQuery(event.currentTarget.value)} /></label>
          <ul className="admin-list">
            {videos.map((video) => <li key={video.id}>
              <button className="admin-row" type="button" aria-pressed={selected?.id === video.id} disabled={busy}
                onClick={() => { setSelected(video); setNotice(""); setError(""); }}>
                <strong>{video.name_vi}</strong><span>{copy[video.status ?? "missing"]}</span>
              </button>
            </li>)}
          </ul>
          {!videos.length && <p>{copy.noResults}</p>}
        </section>
        <section className="panel flow admin-editor">
          <h2>{copy.videos}</h2>
          {selected ? <form key={selected.id + selected.video_url} onSubmit={save} className="flow">
            <h3>{selected.name_vi}</h3><p>{copy[selected.status ?? "missing"]}</p>
            <label>{copy.videoUrl}<input name="video_url" type="url" maxLength={2048}
              defaultValue={selected.video_url ?? ""} required /></label>
            {selected.video_url && <a className="text-button" href={selected.video_url} target="_blank"
              rel="noopener noreferrer">{copy.openVideo}</a>}
            <div className="actions">
              <button className="button" disabled={busy}>{copy.approve}</button>
              {!selected.approved && <button className="secondary" value="save" disabled={busy}>{copy.savePending}</button>}
            </div>
            {selected.approved && <button className="secondary" value="unpublish" formNoValidate disabled={busy}>{copy.unpublish}</button>}
          </form> : <p>{copy.pick}</p>}
        </section>
      </div>}
    </div>
    {confirmation}
  </Shell>;
}

// nnkienn: chỉ định dạng tỷ lệ đã tính trên máy chủ
function MetricsTable({ data }: { data: components["schemas"]["ProductMetrics"] }) {
  const { t: { metrics: copy }, locale } = useFitCopy();
  const number = new Intl.NumberFormat(locale);
  // nnkienn: phân biệt chưa đến mốc với không có người quay lại
  const percent = (value: number | null) => value === null ? "—" : number.format(value) + "%";
  return <section className="panel flow">
    <h2>{copy.title}</h2>
    <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div><dt>{copy.dau}</dt><dd>{number.format(data.dau)}</dd></div>
      <div><dt>{copy.wau}</dt><dd>{number.format(data.wau)}</dd></div>
      <div><dt>{copy.both}</dt><dd>{percent(data.meal_and_movement_pct)}</dd></div>
      <div><dt>{copy.shared}</dt><dd>{percent(data.card_shared_pct)}</dd></div>
    </dl>
    <p>{copy.hint}</p>
    <div className="grid gap-6 md:grid-cols-[1fr_2fr] items-start">
      <div className="max-h-80 overflow-auto">
        <table className="w-full text-right tabular-nums">
          <thead><tr><th className="text-left">{copy.week}</th><th>{copy.total}</th></tr></thead>
          <tbody>{data.weekly.map(row => <tr key={row.week_start}>
            <th scope="row" className="text-left">{row.week_start}</th><td>{row.registrations}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className="max-h-80 overflow-auto">
        <table className="w-full text-right tabular-nums" aria-label={copy.retention}>
          <thead><tr><th className="text-left">{copy.day}</th><th>{copy.total}</th>
            <th>{copy.d1}</th><th>{copy.d7}</th><th>{copy.d30}</th></tr></thead>
          <tbody>{data.cohorts.map(row => <tr key={row.day}>
            <th scope="row" className="text-left whitespace-nowrap">{row.day}</th><td>{row.registrations}</td>
            <td>{percent(row.d1_pct)}</td><td>{percent(row.d7_pct)}</td><td>{percent(row.d30_pct)}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </div>
  </section>;
}

// nnkienn: hiện số liệu và cảnh báo theo ngày do máy chủ tính, phân biệt thiếu giá với miễn phí
function AIUsage({ data }: { data: components["schemas"]["AIMetric"][] }) {
  const { t: { aiUsage: copy }, locale } = useFitCopy();
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const usd = new Intl.NumberFormat(locale, { maximumFractionDigits: 10 });
  return <section className="panel flow">
    <h2>{copy.title}</h2>
    {data.map(row => (row.cost_alert || row.error_alert) && <Notice key={row.day} status="alert">
      {row.day} · {[row.cost_alert && copy.budget, row.error_alert && copy.alert].filter(Boolean).join(" · ")}
    </Notice>)}
    {!data.length ? <p>{copy.empty}</p> : <div className="max-h-96 overflow-auto">
      <table className="w-full text-right tabular-nums whitespace-nowrap">
        <thead><tr>{[copy.date, copy.flow, copy.model, copy.total, copy.cost, copy.latency, copy.errors,
          copy.down, copy.outcomes].map(label => <th className="p-2" scope="col" key={label}>{label}</th>)}</tr></thead>
        <tbody>{data.map(row => <tr key={JSON.stringify([row.day, row.flow, row.model])}
          className={row.flow === null ? "font-bold" : undefined}>
          <th className="p-2" scope="row">{row.day}</th>
          <td className="p-2">{row.flow ? copy.flows[row.flow] : copy.daily}</td>
          <td className="p-2">{row.flow === null ? "—" : row.model ?? copy.local}</td>
          <td className="p-2">{number.format(row.total)}</td>
          <td className="p-2">{usd.format(row.cost_usd)}
            {row.unpriced > 0 && <div className="muted">{copy.unpriced} · {row.unpriced}</div>}</td>
          <td className="p-2">{number.format(row.p50_ms)} / {number.format(row.p95_ms)}</td>
          <td className="p-2">{number.format(row.error_pct)}%</td>
          <td className="p-2">{row.down_pct === null ? "—" : number.format(row.down_pct) + "%"}</td>
          <td className="p-2 text-left">{Object.entries(copy.labels).map(([key, label]) =>
            row.outcome_pct[key] > 0 && <div key={key}>{label} · {number.format(row.outcome_pct[key])}%</div>)}</td>
        </tr>)}</tbody>
      </table>
    </div>}
  </section>;
}
