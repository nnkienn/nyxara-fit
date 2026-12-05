import { useEffect, useRef, useState } from "react";
import type { ChangeOption } from "@nyxara-fit/shared";
import { Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";

// nnkienn: xác nhận ngày hoặc bài đã chọn trước khi gửi thay đổi
export function ChangeOptions({ label, options, empty, busy, onConfirm, onCancel }: {
  label: string; options: ChangeOption[]; empty: string; busy: boolean;
  onConfirm: (value: string) => void; onCancel: () => void;
}) {
  const { t } = useFitCopy();
  const [value, setValue] = useState("");
  const select = useRef<HTMLSelectElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);

  useEffect(() => { (select.current ?? cancel.current)?.focus(); }, []);

  return <form className="flow" onSubmit={(event) => {
    event.preventDefault();
    if (value && !busy) onConfirm(value);
  }}>
    {options.length ? <label>{label}
      <select ref={select} value={value} required disabled={busy} onChange={(event) => setValue(event.target.value)}>
        <option value="">{t.choose}</option>
        {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label> : <Notice>{empty}</Notice>}
    <div className="actions">
      {options.length > 0 && <button className="button" disabled={!value || busy}>{t.planEdit.confirm}</button>}
      <button ref={cancel} type="button" className="secondary" onClick={onCancel} disabled={busy}>{t.security.cancel}</button>
    </div>
  </form>;
}
