"use client";

import { useEffect, useRef, useState } from "react";
import { apiData, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { useConfirmation } from "@/components/layout/confirm-dialog";
import { SettingAction } from "@/modules/account/components/settings-layout";
import { NavIcon, Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";

type MemoryField = components["schemas"]["MemoryField"];
const icons = { spice: "flame", usual_dish: "bowl", workout_time: "calendar" } as const;

// nnkienn: xem, đổi và xoá một sở thích sau khi xác nhận; lọc món hay ăn trực tiếp trên backend
export function UserMemorySettings({ simple }: { simple: boolean }) {
  const { t, easy } = useFitCopy();
  const copy = t.memory;
  const [fields, setFields] = useState<MemoryField[]>();
  const [kind, setKind] = useState<MemoryField["kind"]>();
  const [field, setField] = useState<MemoryField>();
  const [searchOptions, setSearchOptions] = useState<MemoryField["options"]>();
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [value, setValue] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const { requestConfirmation, confirmation } = useConfirmation();

  const choice = fields?.find(item => item.kind === kind);
  const trimmedQuery = query.trim();
  const options = field?.kind === "usual_dish" && trimmedQuery
    ? (searchOptions ?? [])
    : (field?.options ?? []);

  const canSave = !busy && value !== (field?.value ?? "") && (!trimmedQuery || options.some(option => option.value === value));

  useEffect(() => {
    if (field) dialog.current?.showModal();
  }, [field]);

  useEffect(() => {
    if (field?.kind !== "usual_dish" || !trimmedQuery) {
      setSearchOptions(undefined);
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    void browserApi.GET("/profiles/me/user-memory", {
      params: { query: { q: trimmedQuery } }, signal,
    }).then(apiData).then(result => {
      if (signal.aborted) return;
      const matched = result.find(item => item.kind === "usual_dish");
      setSearchOptions(matched?.options ?? []);
    }).catch(failure => {
      if (!signal.aborted) setError(errorText(failure, t.error, t.offline));
    });
    return () => controller.abort();
  }, [field?.kind, trimmedQuery, t.error, t.offline]);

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
    if (!canSave) return;
    const action = value ? copy.save : copy.remove;
    if (!await requestConfirmation(value ? copy.confirm : copy.confirmRemove, action,
      !value && !simple, { description: value ? label(item, value) : label(item, item.value) })) return;
    setBusy(true);
    setError("");
    try {
      const result = apiData(await browserApi.PUT("/profiles/me/user-memory/{kind}", {
        params: { path: { kind: item.kind } }, body: { value: value || null },
      }));
      setFields(result);
      dialog.current?.close();
      setSaved(true);
    } catch (failure) {
      setError(errorText(failure, t.error, t.offline));
    } finally {
      setBusy(false);
    }
  }

  // nnkienn: mở lại từ lựa chọn đã lưu, không giữ thay đổi đã hủy
  function edit(item: MemoryField) {
    setField(item);
    setQuery("");
    setValue(item.value ?? "");
    setSaved(false);
    setError("");
  }

  return <section className={simple ? "panel setup-card flow" : "fit-setting-group"}>
    {simple && <h1 tabIndex={-1}>{easy.memory.title}</h1>}
    {!fields && error && <Notice status="alert">{error}</Notice>}
    {saved && <p className="notice" role="status">{copy.saved}</p>}
    {confirmation}
    {!fields ? (error ? <button className="button" onClick={() => setAttempt(current => current + 1)}>{t.retry}</button>
      : <p role="status">{t.loading}</p>)
      : !simple ? <div className="fit-setting-list">
        {fields.map(item => <SettingAction key={item.kind} icon={icons[item.kind]} label={copy.fields[item.kind]}
          detail={label(item, item.value)} aria-haspopup="dialog" onClick={() => edit(item)} />)}
      </div> : <>
        <fieldset className="flow">
          <legend>{easy.memory.choose}</legend>
          {fields.map(item => <label className="check" key={item.kind}>
            <input type="radio" name="memory" checked={kind === item.kind} onChange={() => setKind(item.kind)} />
            <span><strong>{copy.fields[item.kind]}</strong><br />{label(item, item.value)}</span>
          </label>)}
        </fieldset>
        <button className="button" disabled={!choice} aria-haspopup="dialog" onClick={() => choice && edit(choice)}>{t.coach.continue}</button>
      </>}
    <dialog className="panel fit-confirm-dialog fit-memory-dialog" ref={dialog} aria-labelledby="memory-title"
      onClose={() => setField(undefined)} onCancel={event => { if (busy) event.preventDefault(); }}>
      {field && <form onSubmit={event => { event.preventDefault(); void save(field); }}>
        <h2 id="memory-title"><NavIcon name={icons[field.kind]} />{copy.fields[field.kind]}</h2>
        {field.kind === "usual_dish" && <input type="search" placeholder={t.nutrition.search} aria-label={t.nutrition.search}
          value={query} disabled={busy} onChange={event => setQuery(event.target.value)} />}
        <fieldset className="fit-memory-options" aria-labelledby="memory-title" disabled={busy}>
          {options.map(option => <label className="check" key={option.value}>
            <input type="radio" name="preference" value={option.value} checked={value === option.value}
              onChange={() => setValue(option.value)} />
            {field.kind === "usual_dish" ? option.name : label(field, option.value)}
          </label>)}
          {!options.length && <p className="muted" role="status">{t.nutrition.noDishes}</p>}
          {field.value && !trimmedQuery && <label className="check fit-memory-remove">
            <input type="radio" name="preference" value="" checked={!value} onChange={() => setValue("")} />
            {copy.remove}
          </label>}
        </fieldset>
        {error && <Notice status="alert">{error}</Notice>}
        <div className="actions">
          <button type="button" className="secondary" disabled={busy} onClick={() => dialog.current?.close()}>{t.security.cancel}</button>
          <button className={simple || value || !field.value ? "button" : "danger-button"}
            disabled={!canSave}>
            {value || !field.value ? copy.save : copy.remove}
          </button>
        </div>
      </form>}
    </dialog>
  </section>;
}
