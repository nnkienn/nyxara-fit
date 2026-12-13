import { useEffect, useState } from "react";
import { apiData, simpleActivity, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { useConfirmation } from "@/components/layout/confirm-dialog";
import { Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";

type Activity = components["schemas"]["ActivityEntry"];

// nnkienn: hiển thị số phút và năng lượng ở đúng ngày của hồ sơ
export function FreeActivity({ onChange, simple = false, back }: {
  onChange: () => void;
} & ({ simple: true; back: () => void } | { simple?: false; back?: never })) {
  const { t, easy, locale } = useFitCopy();
  const copy = t.freeActivity;
  const number = new Intl.NumberFormat(locale);
  const [entries, setEntries] = useState<Activity[]>();
  const [kind, setKind] = useState<Activity["kind"]>("walking");
  const [intensity, setIntensity] = useState<Activity["intensity"]>(null);
  const [minutes, setMinutes] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { requestConfirmation, confirmation } = useConfirmation();
  const { kinds, levels, body } = simpleActivity(t, kind, minutes, intensity, name);
  const [timerKey, setTimerKey] = useState("");
  const [started, setStarted] = useState(0);
  const [now, setNow] = useState(0);
  const [timed, setTimed] = useState(false);
  const open = simple || !!entries;
  const seconds = Math.max(0, Math.floor((now - started) / 1000));
  const elapsed = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");

  useEffect(() => {
    if (!open) return;
    let active = true;
    // nnkienn: khôi phục mốc giờ riêng của hồ sơ khi mở lại biểu mẫu
    async function restore() {
      try {
        const { id } = apiData(await browserApi.GET("/profiles/me"));
        const key = `fit-activity:${id}:started_at`;
        const value = Number(localStorage.getItem(key));
        if (active) {
          setTimerKey(key);
          setStarted(Number.isFinite(value) && value > 0 ? value : 0);
          setNow(Date.now());
        }
      } catch {
        if (active) setError(copy.timerError);
      }
    }
    void restore();
    return () => { active = false; setTimerKey(""); };
  }, [open, copy.timerError]);

  useEffect(() => {
    if (!open || !started) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [open, started]);

  // nnkienn: tính từ giờ thực để tính cả thời gian tắt màn hình
  function toggleTimer() {
    if (!timerKey || busy) return;
    const time = Date.now();
    setBusy(true);
    setError("");
    try {
      if (started) {
        localStorage.removeItem(timerKey);
        setMinutes(String(Math.max(1, Math.round((time - started) / 60000))));
        setStarted(0);
        setTimed(true);
      } else {
        localStorage.setItem(timerKey, String(time));
        setNow(time);
        setStarted(time);
        setTimed(false);
      }
    } catch {
      setStarted(0);
      setError(copy.timerError);
    } finally {
      setBusy(false);
    }
  }

  const optional = kind === "pickleball" || kind === "other";

  // nnkienn: mở danh sách hôm nay hoặc cập nhật sau khi máy chủ xác nhận
  async function update(action: "open" | "save" | Activity) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (action === "open") {
        setEntries(apiData(await browserApi.GET("/activity-logs")));
        return;
      }
      if (action === "save") {
        if (!body || started) return;
        const description = `${body.name ?? copy.kinds[kind]} · ${copy.minutes.replace("{count}", number.format(body.minutes))}`;
        if (simple && !await requestConfirmation(easy.freeActivity.confirm, copy.save, false, { description })) return;
        const saved = apiData(await browserApi.POST("/activity-logs", { body }));
        if (!simple) setEntries([saved, ...(entries ?? [])]);
        setMinutes("");
        setName("");
        setTimed(false);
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
    {!simple && <button type="button" className="secondary" disabled={busy} aria-expanded={open}
      onClick={() => { if (entries) { setEntries(undefined); setError(""); } else void update("open"); }}>
      {open ? copy.close : copy.open}
    </button>}
    {error && <Notice status="alert">{error}</Notice>}
    {open && <section className={simple ? "flow" : "panel flow"} aria-busy={busy}>
      <form className="flow" onSubmit={event => { event.preventDefault(); void update("save"); }}>
        <fieldset className="flow" disabled={busy}>
          <legend>{copy.kind}</legend>
          <div className={simple ? "flow" : "actions"}>
            {kinds.map(value => <label key={value} className="check">
              <input type="radio" name="kind" checked={kind === value}
                onChange={() => { setKind(value); setIntensity(null); }} />{copy.kinds[value]}
            </label>)}
          </div>
        </fieldset>
        {kind === "other" && <label>{copy.name}<input required maxLength={60} value={name}
          onChange={event => setName(event.target.value)} disabled={busy} /></label>}
        <label>{copy.duration}<input name="minutes" type="number" inputMode="numeric" min={1} max={600}
          required value={minutes} onChange={event => { setMinutes(event.target.value); setTimed(false); }} disabled={busy || !!started} /></label>
        {timed && <p>{copy.checkTime}</p>}
        {(!minutes || !!started) && <button type="button" className="secondary" disabled={busy || !timerKey}
          onClick={toggleTimer}>{started ? elapsed + " · " + copy.stopTimer : copy.startTimer}</button>}
        <fieldset className="flow" disabled={busy}>
          <legend>{copy.intensity}{optional && ` (${copy.optional})`}</legend>
          {levels.map(level => <label key={level ?? "none"} className="check">
            <input type="radio" name="intensity" checked={intensity === level} onChange={() => setIntensity(level)} />
            {level ? copy.levels[level] : copy.clear}
          </label>)}
        </fieldset>
        {!simple && !optional && <p className="muted">{copy.reference[kind]} {copy.cap}</p>}
        {(!simple || (!!minutes && !started)) && <button className="button" disabled={!body || busy || !!started}>{copy.save}</button>}
        {simple && <button type="button" className="secondary" disabled={busy} onClick={back}>{easy.back}</button>}
      </form>
      {entries && <>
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
      </>}
      {confirmation}
    </section>}
  </>;
}
