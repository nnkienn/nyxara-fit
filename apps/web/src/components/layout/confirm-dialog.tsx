import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useFitCopy } from "@/i18n/copy";

// nnkienn: xác nhận bằng hộp thoại native, Escape và Hủy trả focus về nút mở
export function ConfirmDialog({ dialog, title, description, confirm, onConfirm, onDismiss, danger }: {
  dialog: RefObject<HTMLDialogElement | null>;
  title: string;
  description?: string;
  confirm: string;
  onConfirm: () => void;
  onDismiss?: () => void;
  danger?: boolean;
}) {
  const { t } = useFitCopy();
  const id = useId();
  return <dialog className="fit-confirm-dialog panel" ref={dialog} aria-labelledby={id}
    aria-describedby={description ? id + "-description" : undefined} onClose={event => {
      const confirmed = event.currentTarget.returnValue === "confirm";
      event.currentTarget.returnValue = "";
      if (confirmed) onConfirm();
      else onDismiss?.();
    }}>
    <form method="dialog" className="flow">
      <h2 id={id}>{title}</h2>
      {description && <p id={id + "-description"}>{description}</p>}
      <div className="actions">
        <button className="secondary" value="cancel" autoFocus>{t.journal.cancel}</button>
        <button className={danger ? "danger-button" : "button"} value="confirm">{confirm}</button>
      </div>
    </form>
  </dialog>;
}

// nnkienn: chờ người dùng xác nhận thao tác, giải quyết cả khi đóng bằng Escape
export function useConfirmation() {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef<(confirmed: boolean) => void>(undefined);
  const [prompt, setPrompt] = useState<{ title: string; label: string; danger: boolean }>();

  // nnkienn: kết thúc mỗi yêu cầu đúng một lần, kể cả khi rời màn
  function settle(confirmed: boolean) {
    const resolve = pending.current;
    pending.current = undefined;
    resolve?.(confirmed);
  }

  useEffect(() => () => settle(false), []);
  useLayoutEffect(() => {
    if (prompt && pending.current) dialog.current?.showModal();
  }, [prompt]);

  // nnkienn: giữ nguyên dữ liệu thao tác trong lúc hộp thoại mở
  function requestConfirmation(title: string, label: string, danger = false) {
    if (!dialog.current || pending.current) return Promise.resolve(false);
    return new Promise<boolean>(resolve => {
      pending.current = resolve;
      setPrompt({ title, label, danger });
    });
  }

  return {
    requestConfirmation,
    confirmation: <ConfirmDialog dialog={dialog} title={prompt?.title ?? ""} confirm={prompt?.label ?? ""} danger={prompt?.danger}
      onConfirm={() => settle(true)} onDismiss={() => settle(false)} />,
  };
}
