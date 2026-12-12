import { useState } from "react";
import { apiData, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { useConfirmation } from "@/components/layout/confirm-dialog";
import { Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";

type Activity = components["schemas"]["ActivityEntry"];

// nnkienn: hiển thị số phút và năng lượng ở đúng ngày của hồ sơ
export function FreeActivity({ onChange }: { onChange: () => void }) {
  const { t, locale } = useFitCopy();
  const copy = t.freeActivity;
  const number = new Intl.NumberFormat(locale);
  const [entries, setEntries] = useState<Activity[]>();
  const [kind, setKind] = useState<Activity["kind"]>("walking");
  const [intensity, setIntensity] = useState<Activity["intensity"]>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { requestConfirmation, confirmation } = useConfirmation();
  const optional = kind === "pickleball" || kind === "other";

  // nnkienn: mở danh sách hôm nay hoặc cập nhật sau khi máy chủ xác nhận
  async function update(action: "open" | HTMLFormElement | Activity) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (action === "open") {
        setEntries(apiData(await browserApi.GET("/activity-logs")));
        return;
      }
      if (action instanceof HTMLFormElement) {
        const form = new FormData(action);
        const saved = apiData(await browserApi.POST("/activity-logs", { body: {
          kind, intensity, minutes: Number(form.get("minutes")), name: form.get("name")?.toString(),
        } }));
        setEntries([saved, ...(entries ?? [])]);
        action.reset();
        setIntensity(null);
      } else {
        apiData(await browserApi.DELETE("/activity-logs/{entry_id}", { params: { path: { entry_id: action.id } } }));
        setEntries(entries?.filter(item => item.id !== action.id));
      }
      onChange();
    } catch (failure) {
      setError(errorText(failure, t.error, t.offline));
    } finally {
      setBusy(false);
    }
  }

  // nnkienn: xác nhận đúng lần ghi trước khi xóa
  async function remove(entry: Activity) {
    const description = `${entry.name ?? copy.kinds[entry.kind]} · ${copy.minutes.replace("{count}", number.format(entry.minutes))}`;
    if (await requestConfirmation(copy.confirm, t.journal.remove, true, { description })) {
      await update(entry);
    }
  }

  return <>
    <button type="button" className="secondary" disabled={busy} aria-expanded={!!entries}
      onClick={() => { if (entries) { setEntries(undefined); setError(""); } else void update("open"); }}>
      {entries ? copy.close : copy.open}
    </button>
    {error && <Notice status="alert">{error}</Notice>}
    {entries && <section className="panel flow" aria-busy={busy}>
      <form className="flow" onSubmit={event => { event.preventDefault(); void update(event.currentTarget); }}>
        <h2>{copy.kind}</h2>
        <div className="actions" role="group" aria-label={copy.kind}>
          {(Object.keys(copy.kinds) as Activity["kind"][]).map(value =>
            <button type="button" className="segment-button" key={value} aria-pressed={kind === value}
              disabled={busy} onClick={() => { setKind(value); setIntensity(null); }}>{copy.kinds[value]}</button>)}
        </div>
        {kind === "other" && <label>{copy.name}<input name="name" required maxLength={60} pattern=".*\S.*" disabled={busy} /></label>}
        <label>{copy.duration}<input name="minutes" type="number" inputMode="numeric" min={1} max={600} required disabled={busy} /></label>
        <fieldset className="flow" disabled={busy}>
          <legend>{copy.intensity}{optional && ` (${copy.optional})`}</legend>
          {(Object.keys(copy.levels) as (keyof typeof copy.levels)[]).map(level =>
            <label key={level} className="check"><input type="radio" name="intensity" required={!optional}
              checked={intensity === level} onChange={() => setIntensity(level)} />{copy.levels[level]}</label>)}
          {optional && intensity && <button type="button" className="text-button" onClick={() => setIntensity(null)}>{copy.clear}</button>}
        </fieldset>
        {!optional && <p className="muted">{copy.reference[kind]} {copy.cap}</p>}
        <button className="button" disabled={busy}>{copy.save}</button>
      </form>
      <h2>{copy.today}</h2>
      <div className="flow" aria-live="polite">
        {!entries.length && <p className="muted">{copy.empty}</p>}
        {entries.map(entry => <div className="actions" key={entry.id}>
          <div style={{ flex: 1, overflowWrap: "anywhere" }}>
            <strong>{entry.name ?? copy.kinds[entry.kind]} · {copy.minutes.replace("{count}", number.format(entry.minutes))}</strong>
            {entry.estimated_kcal != null && <p className="muted">{copy.estimate.replace("{count}", number.format(entry.estimated_kcal))}</p>}
          </div>
          <button type="button" className="danger-button" disabled={busy} onClick={() => void remove(entry)}>{t.journal.remove}</button>
        </div>)}
      </div>
      {confirmation}
    </section>}
  </>;
}
