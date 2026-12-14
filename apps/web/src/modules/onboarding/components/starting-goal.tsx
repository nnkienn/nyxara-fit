"use client";

import { useState } from "react";
import type { components } from "@nyxara-fit/shared";
import { useConfirmation } from "@/components/layout/confirm-dialog";
import { Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";

type Goal = components["schemas"]["StartingGoalInput"]["goal"];
const goals = ["meal", "training"] as const satisfies readonly Goal[];

// nnkienn: dùng cùng hai lựa chọn khi bắt đầu và khi đổi trong Cài đặt
export function StartingGoal({ simple, editing, current, busy, error, onSave }: {
  simple: boolean;
  editing: boolean;
  current?: Goal | null;
  busy: boolean;
  error: string;
  onSave: (goal: Goal) => Promise<void>;
}) {
  const { t, easy } = useFitCopy();
  const copy = t.startingGoal;
  const labels = simple ? easy.startingGoal : copy;
  const [selected, setSelected] = useState(current);
  const { requestConfirmation, confirmation } = useConfirmation();
  const title = editing ? labels.title : copy.question;

  return <section className="panel setup-card flow" aria-busy={busy}>
    <h1 tabIndex={-1}>{title}</h1>
    {error && <Notice status="alert">{error}</Notice>}
    {editing ? <form className="flow" onSubmit={async event => {
      event.preventDefault();
      if (!selected || selected === current || busy) return;
      if (simple && !await requestConfirmation(copy.confirm, copy.save, false, {
        description: labels[selected], cancelLabel: t.security.cancel,
      })) return;
      await onSave(selected);
    }}>
      <fieldset className="flow" aria-label={title} disabled={busy}>
        {goals.map(goal => <label className="check" key={goal}>
          <input type="radio" name="starting-goal" checked={selected === goal}
            onChange={() => setSelected(goal)} />{labels[goal]}
        </label>)}
      </fieldset>
      <button className="button" disabled={busy || !selected || selected === current}>{copy.save}</button>
    </form> : goals.map(goal => <button className="button" key={goal} type="button" disabled={busy}
      onClick={() => void onSave(goal)}>{labels[goal]}</button>)}
    {editing && confirmation}
  </section>;
}
