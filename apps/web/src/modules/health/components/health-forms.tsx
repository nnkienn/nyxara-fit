"use client";

import Image from "next/image";
import { useFitCopy } from "@/i18n/copy";
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import {
  apiData, invalidProfileFields, profileFieldError, profileChoices, profileDraft, profileFieldLabels, profileFieldVisible, profileRequest, profileWizardSteps,
  type components, type ProfileDraft, type ProfileField,
} from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Notice } from "@/components/layout/shell";
import fitMascot from "../../../../../../packages/shared/assets/fit-mascot.png";

type HealthStatus = components["schemas"]["HealthStatus"];
type ScreeningInput = components["schemas"]["ScreeningInput"];
type Update = () => Promise<void>;

const goalArt: Partial<Record<string, string | typeof fitMascot>> = {
  lose_fat: "/images/dashboard-run.webp",
  gain_muscle: "/images/dashboard-training.webp",
  maintain: "/images/dashboard-stretch.webp",
  stay_healthy: fitMascot,
};

// nnkienn: tiến độ dạng đoạn, có nhãn và số bước cho trình đọc màn hình
function WizardProgress({ label, spoken, current, total }: { label: string; spoken: string; current: number; total: number }) {
  return <div className="wizard-progress" style={{ "--step-count": total } as CSSProperties}>
    <p aria-hidden="true">
      <span className="wizard-progress-label"><Image src={fitMascot} className="wizard-mascot" alt="" width={31} height={31} />{label}</span>
      <span>{current} <span className="wizard-total">/ {total}</span></span>
    </p>
    <progress max={total} value={current} aria-label={label} aria-valuetext={spoken} />
  </div>;
}

// nnkienn: bước đồng ý riêng, trước khi mở biểu mẫu dữ liệu sức khỏe
export function ConsentForm({ id, version, onSaved }: { id: string; version: string; onSaved: Update }) {
  const { t } = useFitCopy();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // nnkienn: chỉ gửi phiên bản đồng ý khi người dùng chọn xác nhận
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      apiData(await browserApi.PUT("/profiles/{profile_id}/health-consent", {
        params: { path: { profile_id: id } }, body: { version },
      }));
      await onSaved();
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }
  return <section className="panel setup-card setup-wizard flow">
    <header className="setup-heading">
      <h1 tabIndex={-1}>{t.consent.title}</h1>
      <p>{t.consent.body}</p>
    </header>
    <form method="post" className="flow" onSubmit={submit} aria-busy={busy}>
      <label className="check coach-consent"><input type="checkbox" required />{t.consent.choice}</label>
      {error && <Notice status="alert">{error}</Notice>}
      <button className="button" disabled={busy}>{busy ? t.loading : t.consent.action}</button>
    </form>
  </section>;
}

// nnkienn: chỉnh một nhóm nhỏ mỗi bước và giữ lựa chọn khi quay lại
export function ProfileForm({ id, previous, onSaved, simple }: {
  id: string; previous?: HealthStatus["health"]; onSaved: Update; simple: boolean;
}) {
  const { t } = useFitCopy();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState(() => profileDraft(previous));
  const [invalid, setInvalid] = useState<ProfileField[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const steps = profileWizardSteps(simple);
  const group = steps[step];
  const copy = t.coach.steps[group.id];
  const field = group.fields[0];
  const singleField = simple && group.fields.length === 1;
  const progress = t.coach.profileProgress.replace("{current}", String(step + 1)).replace("{total}", String(steps.length));
  useEffect(() => { heading.current?.focus(); }, [step]);

  // nnkienn: kiểm bước đang nhập và lưu nguyên hồ sơ sau bước cuối
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const invalidFields = invalidProfileFields(draft, group.fields);
    setInvalid(invalidFields);
    setError("");
    if (invalidFields.length) {
      const field = event.currentTarget.elements.namedItem(invalidFields[0]);
      if (field instanceof RadioNodeList) (field[0] as HTMLElement | undefined)?.focus();
      else if (field instanceof HTMLElement) field.focus();
      return;
    }
    if (step < steps.length - 1) {
      setStep(step + 1);
      return;
    }
    setBusy(true);
    try {
      apiData(await browserApi.PUT("/profiles/{profile_id}/health", {
        params: { path: { profile_id: id } }, body: profileRequest(draft, previous),
      }));
      await onSaved();
    } catch (failure) {
      setError(errorText(failure, t.coach.saveProfileError));
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel setup-card setup-wizard flow">
    <WizardProgress label={t.setup.steps[1]} spoken={progress} current={step + 1} total={steps.length} />
    <header className="setup-heading wizard-step" key={`heading-${group.id}`}>
      <h1 ref={heading} tabIndex={-1}>{singleField ? t.profileForm[profileFieldLabels[field]] : copy.question}</h1>
      {!singleField && <p>{copy.hint}</p>}
    </header>
    <form key={field} method="post" noValidate onSubmit={submit} className="flow wizard-step" aria-busy={busy}>
      <fieldset className="wizard-fields" disabled={busy}>
        {group.fields.filter(field => profileFieldVisible(draft, field)).map(field => <ProfileControl key={field} field={field} draft={draft}
          invalid={invalid.includes(field)} onChange={value => {
            setDraft(current => ({ ...current, [field]: value }));
            setInvalid(current => current.filter(name => name !== field));
            setError("");
          }} />)}
      </fieldset>
      {error && <Notice status="alert">{error}</Notice>}
      <div className="actions setup-actions">
        {step > 0 && <button type="button" className="secondary" disabled={busy} onClick={() => {
          setError(""); setInvalid([]); setStep(step - 1);
        }}>{t.coach.back}</button>}
        <button className="button" disabled={busy}>{busy ? t.loading : step === steps.length - 1 ? t.profileForm.save : t.coach.continue}</button>
      </div>
    </form>
  </section>;
}

// nnkienn: hiển thị lựa chọn theo từng nhóm và gắn lỗi vào đúng trường
function ProfileControl({ field, draft, invalid, onChange }: {
  field: ProfileField; draft: ProfileDraft; invalid: boolean; onChange: (value: string | string[]) => void;
}) {
  const { t } = useFitCopy();
  const label = t.profileForm[profileFieldLabels[field]];
  const options = profileChoices(t, field);
  const hints: Record<string, string> | undefined = field === "goal" ? t.profileForm.goalHints
    : field === "setting" ? t.profileForm.settingHints : undefined;
  const value = draft[field];
  const multiple = Array.isArray(value);
  const error = profileFieldError(t, field);
  const errorId = "coach-error-" + field;
  const feedback = invalid ? <p className="coach-field-error" id={errorId} role="alert">{error}</p> : null;
  if (options) {
    const group = <fieldset className="coach-choice-group">
      <legend className={hints || field === "equipment" ? "sr-only" : undefined}>{label}</legend>
      <div className={field === "sessions_per_week" ? "coach-choices coach-numbers" : "coach-choices"} data-field={field}>
        {Object.entries(options).map(([key, text]) => <label key={key} className={hints ? "check coach-choice wizard-card" : "check coach-choice"}
          data-custom={key === "other" || undefined} data-option={key}>
          <input className="sr-only" type={multiple ? "checkbox" : "radio"} name={field} value={key}
            checked={multiple ? value.includes(key) : value === key}
            aria-invalid={invalid || undefined} aria-describedby={invalid ? errorId : undefined}
            onChange={({ target }) => onChange(multiple
              ? target.checked ? [...value, key] : value.filter(item => item !== key)
              : key)} />
          {field === "goal" && goalArt[key] && <span className="wizard-goal-art" aria-hidden="true">
            <Image src={goalArt[key]} alt="" fill sizes="(max-width: 480px) 45vw, 280px" />
          </span>}
          <span className="wizard-option-copy"><span className="wizard-option-label">{text}</span>{hints && <small>{hints[key]}</small>}</span>
          <span className="wizard-choice-indicator" aria-hidden="true" />
        </label>)}
      </div>
      {feedback}
    </fieldset>;
    return field === "equipment" ? <details className="coach-equipment">
      <summary>{t.coach.gearDetails}{Array.isArray(value) && value.length > 0 ? ` (${value.length})` : ""}</summary>
      {group}
    </details> : group;
  }
  const note = field === "goal_note" || field === "setting_note";
  const type = note ? "text" : field === "birth_date" ? "date" : field === "preferred_time" ? "time" : "number";
  return <div className={note ? "coach-input wizard-note" : "coach-input"}>
    <label><span>{label}{field === "setting_note" && draft.setting === "park" && <small> · {t.profileForm.optional}</small>}</span>
      <input name={field} type={type} step={type === "number" ? "0.1" : undefined} maxLength={note ? 160 : undefined}
      placeholder={note ? field === "goal_note" ? t.profileForm.goalExample : t.profileForm.settingExample : undefined}
      inputMode={type === "number" ? "decimal" : undefined} autoComplete={type === "date" ? "bday" : undefined}
      value={String(value)} aria-invalid={invalid || undefined} aria-describedby={invalid ? errorId : undefined}
      onChange={({ target }) => onChange(target.value)} /></label>
    {feedback}
  </div>;
}

// nnkienn: bắt người dùng trả lời từng câu, hiển thị kết quả của backend
export function ScreeningForm({ id, onSaved }: { id: string; onSaved: Update }) {
  const { t } = useFitCopy();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Partial<ScreeningInput>>({});
  const question = useRef<HTMLHeadingElement>(null);
  const entries = Object.entries(t.screening.questions) as [keyof ScreeningInput, string][];
  const [key, label] = entries[step];
  const last = step === entries.length - 1;

  useEffect(() => { question.current?.focus(); }, [step]);
  // nnkienn: gửi đáp án có không mà không phân loại sức khỏe ở trình duyệt
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || typeof answers[key] !== "boolean") return;
    if (!last) {
      setStep(step + 1);
      return;
    }
    setBusy(true);
    setError("");
    try {
      apiData(await browserApi.POST("/profiles/{profile_id}/screening", {
        params: { path: { profile_id: id } }, body: answers as ScreeningInput,
      }));
      await onSaved();
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }
  const progress = t.setup.question.replace("{current}", String(step + 1)).replace("{total}", String(entries.length));
  return <section className="panel setup-card setup-wizard flow">
    <WizardProgress label={t.screening.title} spoken={progress} current={step + 1} total={entries.length} />
    <header className="setup-heading wizard-step" key={key}>
      <h1 ref={question} tabIndex={-1}>{label}</h1>
      {step === 0 && <p>{t.coach.safety}</p>}
    </header>
    <form method="post" className="flow" onSubmit={submit} aria-busy={busy}>
      <fieldset className="setup-question" disabled={busy}>
        <legend className="sr-only">{label}</legend>
        <div className="setup-answers wizard-step" key={key}>
          {[true, false].map((answer) => <label className="check coach-choice" key={String(answer)}>
            <input className="sr-only" type="radio" name={key} checked={answers[key] === answer}
              onChange={() => setAnswers({ ...answers, [key]: answer })} required />
            <span className="wizard-option-label">{answer ? t.screening.yes : t.screening.no}</span>
            <span className="wizard-choice-indicator" aria-hidden="true" />
          </label>)}
        </div>
      </fieldset>
      {error && <Notice status="alert">{error}</Notice>}
      <div className="actions setup-actions">
        {step > 0 && <button type="button" className="secondary" disabled={busy} onClick={() => {
          setError(""); setStep(step - 1);
        }}>{t.setup.previous}</button>}
        <button className="button" disabled={busy}>{busy ? t.loading : last ? t.screening.action : t.coach.continue}</button>
      </div>
    </form>
  </section>;
}
