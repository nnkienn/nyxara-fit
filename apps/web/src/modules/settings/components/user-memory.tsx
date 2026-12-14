"use client";

import { useEffect, useState } from "react";
import { apiData, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { useConfirmation } from "@/components/layout/confirm-dialog";
import { Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";

type MemoryField = components["schemas"]["MemoryField"];

// nnkienn: xem, đổi và xoá một sở thích sau khi xác nhận
export function UserMemorySettings({ simple }: { simple: boolean }) {
  const { t, easy } = useFitCopy();
  const copy = t.memory;
  const [fields, setFields] = useState<MemoryField[]>();
  const [kind, setKind] = useState<MemoryField["kind"]>();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const { requestConfirmation, confirmation } = useConfirmation();
  const field = fields?.find(item => item.kind === kind);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setError("");
    void browserApi.GET("/profiles/me/user-memory", { signal }).then(apiData).then(result => {
      if (!signal.aborted) setFields(result);
    }).catch(failure => { if (!signal.aborted) setError(errorText(failure, t.error, t.offline)); });
    return () => controller.abort();
  }, [attempt, t.error, t.offline]);

  // nnkienn: hiện chữ theo ngôn ngữ giao diện và tên thật của món trong kho
  function label(item: MemoryField, key: string | null) {
    if (!key) return copy.empty;
    const languageLabel = item.kind === "usual_dish" ? undefined : copy.values[key as keyof typeof copy.values];
    return languageLabel ?? item.options.find(option => option.value === key)?.name ?? copy.unavailable;
  }

  // nnkienn: chỉ thay dữ liệu đang hiện sau khi backend xác nhận đã lưu
  async function save(item: MemoryField) {
    const action = value ? copy.save : copy.remove;
    if (!await requestConfirmation(value ? copy.confirm : copy.confirmRemove, action,
      !value && !simple, { description: value ? label(item, value) : label(item, item.value ?? null) })) return;
    setBusy(true);
    setError("");
    try {
      const result = apiData(await browserApi.PUT("/profiles/me/user-memory/{kind}", {
        params: { path: { kind: item.kind } }, body: { value: value || null },
      }));
      setFields(result);
      setEditing(false);
      setSaved(true);
    } catch (failure) {
      setError(errorText(failure, t.error, t.offline));
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel setup-card flow">
    <h1 tabIndex={-1}>{simple ? easy.memory.title : copy.title}</h1>
    {error && <Notice status="alert">{error}</Notice>}
    {saved && <p role="status">{copy.saved}</p>}
    {confirmation}
    {!fields ? (error ? <button className="button" onClick={() => setAttempt(current => current + 1)}>{t.retry}</button>
      : <p role="status">{t.loading}</p>)
      : editing && field ? <form className="flow" onSubmit={event => { event.preventDefault(); void save(field); }}>
        <label className="flow">
          {copy.fields[field.kind]}
          <select value={value} disabled={busy} onChange={event => setValue(event.target.value)}>
            <option value="">{field.value ? copy.remove : copy.empty}</option>
            {field.value && !field.options.some(option => option.value === field.value)
              && <option value={field.value} disabled>{copy.unavailable}</option>}
            {field.options.map(option => <option key={option.value} value={option.value}>
              {label(field, option.value)}
            </option>)}
          </select>
        </label>
        <button className="button" disabled={busy || value === (field.value ?? "")}>
          {value ? copy.save : copy.remove}
        </button>
      </form> : <>
        <fieldset className="flow">
          <legend>{simple ? easy.memory.choose : copy.choose}</legend>
          {fields.map(item => <label className="check" key={item.kind}>
            <input type="radio" name="memory" checked={kind === item.kind} onChange={() => setKind(item.kind)} />
            <span><strong>{copy.fields[item.kind]}</strong><br />{label(item, item.value ?? null)}</span>
          </label>)}
        </fieldset>
        <button className="button" disabled={!field} onClick={() => {
          setValue(field?.value ?? "");
          setSaved(false);
          setEditing(true);
        }}>{t.coach.continue}</button>
      </>}
  </section>;
}
