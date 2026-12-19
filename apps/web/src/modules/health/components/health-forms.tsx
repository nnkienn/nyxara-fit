"use client";

import { Link } from "@/i18n/navigation";
import Image from "next/image";
import { useFitCopy } from "@/i18n/copy";
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import {
  apiData, invalidProfileFields, profileFieldError, profileChoices, profileDraft, profileFieldLabels, profileFieldVisible, profileRequest, profileWizardSteps,
  type components, type ProfileDraft, type ProfileField,
} from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { useConfirmation } from "@/components/layout/confirm-dialog";
import { NavIcon, Notice } from "@/components/layout/shell";
import { GoalArt, isGoalArt } from "@/modules/health/components/goal-art";
import fitMascot from "../../../../../../packages/shared/assets/fit-mascot.png";

type HealthStatus = components["schemas"]["HealthStatus"];
type HealthOptions = components["schemas"]["HealthOptions"];
type ScreeningInput = components["schemas"]["ScreeningInput"];
type Update = () => Promise<void>;
type EquipmentPlace = "home" | "gym" | "park";
const equipmentPlaces: readonly EquipmentPlace[] = ["home", "gym", "park"];

// nnkienn: lọc nhóm dụng cụ theo nơi tập để không hiện máy tập phòng gym khi chọn Tại nhà
function equipmentPlacesFor(setting: ProfileDraft["setting"]): readonly EquipmentPlace[] {
  if (setting === "home") return ["home"];
  if (setting === "park") return ["park", "home"];
  if (setting === "gym") return ["gym", "home"];
  return equipmentPlaces;
}

// nnkienn: bản nháp trong tab thuộc đúng hồ sơ, chế độ và luồng thiết lập hoặc chỉnh sửa
export function profileWizardKey(id: string, simple: boolean, editing: boolean) {
  return `fit-profile-wizard:${id}:${simple}:${editing}`;
}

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

// nnkienn: bước đồng ý riêng, hiển thị bên kiểm soát và email liên hệ từ backend trước khi mở biểu mẫu sức khỏe
export function ConsentForm({ id, version, controller, simple = false, onSaved }: {
  id: string; version: string; controller?: HealthStatus["data_controller"]; simple?: boolean; onSaved: Update;
}) {
  const { t, easy } = useFitCopy();
  const copy = simple ? easy.consent : t.consent;
  const controllerName = controller?.name?.trim() || t.brand;
  const controllerEmail = controller?.contact_email?.trim() || copy.contactUnset;
  const controllerLine = copy.controller
    .replace("{controller}", () => controllerName)
    .replace("{email}", () => controllerEmail);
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
      <h1 tabIndex={-1}>{copy.title}</h1>
      <p>{copy.body}</p>
      {/* nnkienn: hiển thị tên bên kiểm soát và email liên hệ từ cấu hình backend */}
      <p className="wrap-anywhere">{controllerLine}</p>
      <p><Link className="underline" href="/privacy">{t.legal.privacy.title}</Link> · <Link className="underline" href="/terms">{t.legal.terms.title}</Link></p>
    </header>
    <form method="post" className="flow" onSubmit={submit} aria-busy={busy}>
      <label className="check coach-consent"><input type="checkbox" required />{copy.choice}</label>
      {error && <Notice status="alert">{error}</Notice>}
      <button className="button" disabled={busy} aria-disabled={busy || undefined} aria-busy={busy || undefined}>{copy.action}</button>
    </form>
  </section>;
}

// nnkienn: chỉnh một nhóm nhỏ mỗi bước dùng tùy chọn và ngày server từ backend
export function ProfileForm({ id, previous, options, today, onSaved, simple }: {
  id: string; previous?: HealthStatus["health"]; options?: HealthOptions; today?: string; onSaved: Update; simple: boolean;
}) {
  const { t } = useFitCopy();
  const [step, setStep] = useState(0);
  const [restored, setRestored] = useState(false);
  const storageKey = profileWizardKey(id, simple, !!previous);
  const [draft, setDraft] = useState(() => profileDraft(previous, options));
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
  useEffect(() => {
    const saved = new URLSearchParams(sessionStorage.getItem(storageKey) ?? "");
    const savedStep = Number(saved.get("step"));
    const initial = profileDraft(previous, options);
    for (const field of Object.keys(initial) as ProfileField[]) {
      if (field === "equipment" || field === "painful_joints") {
        if (saved.has(field)) initial[field] = saved.getAll(field).filter(Boolean);
      } else {
        const value = saved.get(field);
        if (value !== null) initial[field] = value;
      }
    }
    setDraft(initial);
    setStep(Number.isInteger(savedStep) && savedStep >= 0 && savedStep < steps.length ? savedStep : 0);
    setRestored(true);
  }, [options, previous, steps.length, storageKey]);

  useEffect(() => {
    if (!restored) return;
    const saved = new URLSearchParams({ step: String(step) });
    for (const [field, value] of Object.entries(draft)) {
      if (Array.isArray(value) && value.length) {
        for (const option of value) saved.append(field, option);
      } else {
        saved.set(field, String(value));
      }
    }
    sessionStorage.setItem(storageKey, saved.toString());
  }, [draft, restored, step, storageKey]);

  useEffect(() => { if (restored) heading.current?.focus(); }, [restored, step]);

  // nnkienn: kiểm bước đang nhập và lưu nguyên hồ sơ sau bước cuối
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const invalidFields = invalidProfileFields(draft, group.fields, options, today);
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
      sessionStorage.removeItem(storageKey);
      await onSaved();
    } catch (failure) {
      setError(errorText(failure, t.coach.saveProfileError));
    } finally {
      setBusy(false);
    }
  }

  if (!restored) return <Notice>{t.loading}</Notice>;

  return <section className="panel setup-card setup-wizard flow">
    <WizardProgress label={t.setup.steps[1]} spoken={progress} current={step + 1} total={steps.length} />
    <header className="setup-heading wizard-step" key={`heading-${group.id}`}>
      <h1 ref={heading} tabIndex={-1}>{singleField ? t.profileForm[profileFieldLabels[field]] : copy.question}</h1>
      {!singleField && <p>{copy.hint}</p>}
    </header>
    <form key={field} method="post" noValidate onSubmit={submit} className="flow wizard-step" data-step={group.id} aria-busy={busy}>
      <fieldset className="wizard-fields" disabled={busy}>
        {group.fields.filter(field => profileFieldVisible(draft, field)).map(field => <ProfileControl key={field} field={field} draft={draft}
          healthOptions={options} invalid={invalid.includes(field)} onChange={value => {
            setDraft(current => {
              const next = { ...current, [field]: value };
              const groups = options?.equipment_groups;
              if (field === "setting" && typeof value === "string" && groups) {
                const allowed = new Set(
                  equipmentPlacesFor(value as ProfileDraft["setting"]).flatMap(
                    place => groups[place] ?? [],
                  ),
                );
                next.equipment = current.equipment.filter(item => allowed.has(item));
              }
              return next;
            });
            setInvalid(current => current.filter(name => name !== field));
            setError("");
          }} />)}
      </fieldset>
      {error && <Notice status="alert">{error}</Notice>}
      <div className="actions setup-actions">
        {step > 0 && <button type="button" className="secondary" disabled={busy} onClick={() => {
          setError(""); setInvalid([]); setStep(step - 1);
        }}>{t.coach.back}</button>}
        <button className="button" disabled={busy} aria-disabled={busy || undefined} aria-busy={busy || undefined}>{step === steps.length - 1 ? t.profileForm.save : t.coach.continue}</button>
      </div>
    </form>
  </section>;
}

// nnkienn: hiển thị lựa chọn theo từng nhóm dùng metadata HealthOptions từ backend
function ProfileControl({ field, draft, healthOptions, invalid, onChange }: {
  field: ProfileField; draft: ProfileDraft; healthOptions?: HealthOptions; invalid: boolean; onChange: (value: string | string[]) => void;
}) {
  const { t } = useFitCopy();
  const label = t.profileForm[profileFieldLabels[field]];
  const options = profileChoices(t, field, healthOptions);
  const hints: Record<string, string> | undefined = field === "goal" ? t.profileForm.goalHints
    : field === "setting" ? t.profileForm.settingHints : undefined;
  const value = draft[field];
  const multiple = Array.isArray(value);
  const error = profileFieldError(t, field);
  const errorId = "coach-error-" + field;
  const feedback = invalid ? <p className="coach-field-error" id={errorId} role="alert">{error}</p> : null;
  if (options) {
    // nnkienn: cùng cách chọn ô cho dụng cụ theo nơi tập và các câu hỏi khác
    const controls = (choices: [string, string][]) => choices.map(([key, text]) => <label key={key} className={hints ? "check coach-choice wizard-card" : "check coach-choice"}
          data-custom={key === "other" || undefined} data-option={key}>
          <input className="sr-only" type={multiple ? "checkbox" : "radio"} name={field} value={key}
            checked={multiple ? value.includes(key) : value === key}
            aria-invalid={invalid || undefined} aria-describedby={invalid ? errorId : undefined}
            onChange={({ target }) => onChange(multiple
              ? target.checked ? [...value, key] : value.filter(item => item !== key)
              : key)} />
          {field === "goal" && isGoalArt(key) && <span className="wizard-goal-art" aria-hidden="true">
            <GoalArt kind={key} />
          </span>}
          <span className="wizard-option-copy"><span className="wizard-option-label">{text}</span>{hints && <small>{hints[key]}</small>}</span>
          <span className="wizard-choice-indicator" aria-hidden="true"><NavIcon name={key === "other" ? "plus" : "check"} /></span>
        </label>);
    if (field === "equipment") {
      const groups = healthOptions?.equipment_groups;
      const visiblePlaces = equipmentPlacesFor(draft.setting);
      return <fieldset className="coach-choice-group">
        <legend>{t.coach.gearDetails}</legend>
        <div className="flow">
          {visiblePlaces.map(place => {
            const items = groups?.[place] ?? [];
            if (!items.length) return null;
            return <fieldset className="coach-choice-group" key={place}>
              <legend>{t.profileForm.settings[place]}</legend>
              <div className="coach-choices" data-field={field}>
                {controls(items.map(key => [key, options[key] ?? key]))}
              </div>
            </fieldset>;
          })}
        </div>
        {feedback}
      </fieldset>;
    }
    return <fieldset className="coach-choice-group">
      <legend className={hints ? "sr-only" : undefined}>{label}</legend>
      <div className={field === "sessions_per_week" ? "coach-choices coach-numbers" : "coach-choices"} data-field={field}>
        {controls(Object.entries(options))}
      </div>
      {feedback}
    </fieldset>;
  }
  const note = field === "goal_note" || field === "setting_note";
  const type = note ? "text" : field === "birth_date" ? "date" : field === "preferred_time" ? "time" : "number";
  return <div className={note ? "coach-input wizard-note" : "coach-input"}>
    <label><span>{label}{field === "setting_note" && draft.setting === "park" && <small> ({t.profileForm.optional})</small>}</span>
      <input name={field} type={type} step={type === "number" ? "0.1" : undefined} maxLength={note ? 160 : undefined}
      placeholder={note ? field === "goal_note" ? t.profileForm.goalExample : t.profileForm.settingExample : undefined}
      inputMode={type === "number" ? "decimal" : undefined} autoComplete={type === "date" ? "bday" : undefined}
      value={String(value)} aria-invalid={invalid || undefined} aria-describedby={invalid ? errorId : undefined}
      onChange={({ target }) => onChange(target.value)} /></label>
    {feedback}
  </div>;
}

// nnkienn: xác nhận danh sách câu hỏi sàng lọc theo screening_questions từ backend
export function ScreeningForm({ id, questions, onSaved, confirmChange = false }: {
  id: string; questions?: HealthOptions["screening_questions"]; onSaved: Update; confirmChange?: boolean;
}) {
  const { t } = useFitCopy();
  const { confirmation, requestConfirmation } = useConfirmation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Partial<ScreeningInput>>({});
  const entries = (questions ?? []).map((key): [keyof ScreeningInput, string] => [key, t.screening.questions[key]]);
  const action = Object.values(selected).some(Boolean) ? t.screening.action : t.screening.none;

  // nnkienn: chỉ ghi tất cả là Không khi người dùng bấm Không có điều nào
  async function submit() {
    if (busy || (confirmChange && !await requestConfirmation(t.screening.confirm, action))) return;
    setBusy(true);
    setError("");
    try {
      const body = Object.fromEntries(entries.map(([key]) => [key, !!selected[key]])) as ScreeningInput;
      apiData(await browserApi.POST("/profiles/{profile_id}/screening", {
        params: { path: { profile_id: id } }, body,
      }));
      await onSaved();
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel setup-card setup-wizard flow">
    {confirmation}
    <header className="setup-heading">
      <h1 tabIndex={-1} id="screening-title">{t.screening.title}</h1>
      <p id="screening-hint">{t.screening.hint}</p>
    </header>
    <form className="flow" onSubmit={event => { event.preventDefault(); void submit(); }} aria-busy={busy}>
      <fieldset className="coach-choice-group" aria-labelledby="screening-title" aria-describedby="screening-hint" disabled={busy}>
        <div className="coach-choices" style={{ gridTemplateColumns: "minmax(0, 1fr)" }}>
          {entries.map(([key, label]) => <label className="check coach-choice" key={key}>
            <input className="sr-only" type="checkbox" name={key} checked={!!selected[key]}
              onChange={({ target }) => setSelected({ ...selected, [key]: target.checked })} />
            <span>{label}</span>
            <span className="wizard-choice-indicator" aria-hidden="true"><NavIcon name="check" /></span>
          </label>)}
        </div>
      </fieldset>
      {error && <Notice status="alert">{error}</Notice>}
      <button className="button" disabled={busy}>{busy ? t.loading : action}</button>
    </form>
  </section>;
}
