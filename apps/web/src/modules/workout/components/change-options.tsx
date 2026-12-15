import { useEffect, useRef, useState } from "react";
import type { ChangeOption } from "@nyxara-fit/shared";
import { NavIcon, Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";

// nnkienn: chọn bài thay thế bằng danh sách chạm trực tiếp thay vì dropdown select
export function ChangeOptions({ label, options, empty, busy, onConfirm, onCancel }: {
  label: string; options: ChangeOption[]; empty: string; busy: boolean;
  onConfirm: (value: string) => void; onCancel: () => void;
}) {
  const { t } = useFitCopy();
  const [value, setValue] = useState("");
  const firstOption = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);

  useEffect(() => { (firstOption.current ?? cancel.current)?.focus(); }, []);

  return <form className="flow" onSubmit={(event) => {
    event.preventDefault();
    if (value && !busy) onConfirm(value);
  }}>
    {options.length ? <fieldset className="fit-swap-options">
      <legend>{label}</legend>
      <div className="fit-swap-list" role="radiogroup" aria-label={label}>
        {options.map((option, index) => {
          const selected = value === option.value;
          return <button key={option.value} ref={index === 0 ? firstOption : undefined} type="button"
            role="radio" aria-checked={selected} className="fit-swap-option" disabled={busy}
            onClick={() => setValue(option.value)}>
            <span>{option.label}</span>
            <span className="fit-swap-check" aria-hidden="true">{selected && <NavIcon name="check" />}</span>
          </button>;
        })}
      </div>
    </fieldset> : <Notice>{empty}</Notice>}
    <div className="actions">
      {options.length > 0 && <button className="button" disabled={!value || busy}>{t.planEdit.confirm}</button>}
      <button ref={cancel} type="button" className="secondary" onClick={onCancel} disabled={busy}>{t.security.cancel}</button>
    </div>
  </form>;
}
