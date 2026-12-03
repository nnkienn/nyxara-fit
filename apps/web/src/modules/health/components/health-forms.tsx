"use client";

import { useState, type FormEvent } from "react";
import { apiData, standard as t, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { Notice } from "@/components/layout/shell";

type HealthStatus = components["schemas"]["HealthStatus"];
type HealthInput = components["schemas"]["HealthProfileInput"];
type ScreeningInput = components["schemas"]["ScreeningInput"];
type Update = () => Promise<void>;

// nnkienn: bước đồng ý riêng, trước khi mở biểu mẫu dữ liệu sức khỏe
export function ConsentForm({ id, version, onSaved }: { id: string; version: string; onSaved: Update }) {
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
  return <section className="panel narrow flow">
    <h1>{t.consent.title}</h1>
    <p>{t.consent.body}</p>
    <form className="flow" onSubmit={submit}>
      <label className="check"><input type="checkbox" required />{t.consent.choice}</label>
      {error && <Notice status="alert">{error}</Notice>}
      <button className="button" disabled={busy}>{busy ? t.loading : t.consent.action}</button>
    </form>
  </section>;
}

type Choices = Record<string, string>;

// nnkienn: trường chọn giá trị có nhãn đọc được bằng bàn phím
function Choice({ name, label, options, value, required = true }: {
  name: string; label: string; options: Choices; value: string; required?: boolean;
}) {
  return <label>{label}<select name={name} defaultValue={value} required={required}>
    <option value="" disabled={required}>{t.choose}</option>
    {Object.entries(options).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
  </select></label>;
}

// nnkienn: đọc các giá trị đã nhập và gửi cùng hợp đồng hồ sơ sử dụng ở API
export function ProfileForm({ id, previous, onSaved }: { id: string; previous?: HealthStatus["health"]; onSaved: Update }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const p = t.profileForm;
  // nnkienn: gửi dữ liệu hồ sơ đã nhập, backend kiểm tuổi và phạm vi
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const body: HealthInput = {
      sex: fields.get("sex") as HealthInput["sex"],
      birth_date: String(fields.get("birth_date")),
      height_cm: Number(fields.get("height_cm")),
      weight_kg: Number(fields.get("weight_kg")),
      activity_level: fields.get("activity_level") as HealthInput["activity_level"],
      goal: fields.get("goal") as HealthInput["goal"],
      setting: fields.get("setting") as HealthInput["setting"],
      level: Number(fields.get("level")),
      sessions_per_week: Number(fields.get("sessions_per_week")),
      equipment: fields.getAll("equipment").map(String),
      painful_joints: fields.getAll("painful_joints") as HealthInput["painful_joints"],
      preferred_time: String(fields.get("preferred_time") || "") || null,
      timezone: previous?.timezone,
      tech_comfort: (fields.get("tech_comfort") || null) as HealthInput["tech_comfort"],
    };
    setBusy(true);
    setError("");
    try {
      apiData(await browserApi.PUT("/profiles/{profile_id}/health", { params: { path: { profile_id: id } }, body }));
      await onSaved();
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }
  return <section className="panel flow">
    <h1>{p.title}</h1>
    <form onSubmit={submit} className="flow">
      <div className="fields">
        <Choice name="sex" label={p.sex} options={p.sexOptions} value={previous?.sex ?? ""} />
        <label>{p.birthDate}<input type="date" name="birth_date" defaultValue={previous?.birth_date} required /></label>
        <label>{p.height}<input type="number" name="height_cm" min={120} max={220} step="0.1" defaultValue={previous?.height_cm} required /></label>
        <label>{p.weight}<input type="number" name="weight_kg" min={30} max={250} step="0.1" defaultValue={previous?.weight_kg} required /></label>
        <Choice name="goal" label={p.goal} options={p.goals} value={previous?.goal ?? ""} />
        <Choice name="activity_level" label={p.activity} options={p.activities} value={previous?.activity_level ?? ""} />
        <Choice name="setting" label={p.setting} options={p.settings} value={previous?.setting ?? ""} />
        <Choice name="level" label={p.level} options={p.levels} value={String(previous?.level ?? 1)} />
        <label>{p.sessionCount}<input type="number" name="sessions_per_week" min={1} max={7} defaultValue={previous?.sessions_per_week ?? 3} required /></label>
        <label>{p.preferredTime}<input type="time" name="preferred_time" defaultValue={previous?.preferred_time?.slice(0, 5)} /></label>
        <Choice name="tech_comfort" label={p.techComfort} options={p.techOptions}
          value={previous?.tech_comfort ?? ""} required={false} />
      </div>
      <fieldset>
        <legend>{p.equipment}</legend>
        <div className="checks">{Object.entries(p.gear).map(([key, label]) =>
          <label key={key} className="check">
            <input type="checkbox" name="equipment" value={key} defaultChecked={previous?.equipment.includes(key)} />{label}
          </label>)}</div>
      </fieldset>
      <fieldset>
        <legend>{p.pain}</legend>
        <div className="checks">{Object.entries(p.joints).map(([key, label]) =>
          <label key={key} className="check">
            <input type="checkbox" name="painful_joints" value={key} defaultChecked={previous?.painful_joints.some((joint) => joint === key)} />{label}
          </label>)}</div>
      </fieldset>
      {error && <Notice status="alert">{error}</Notice>}
      <button className="button" disabled={busy}>{busy ? t.loading : p.save}</button>
    </form>
  </section>;
}

// nnkienn: bắt người dùng trả lời từng câu, hiển thị kết quả của backend
export function ScreeningForm({ id, onSaved }: { id: string; onSaved: Update }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const entries = Object.entries(t.screening.questions);
  // nnkienn: gửi đáp án có không mà không phân loại sức khỏe ở trình duyệt
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const body = Object.fromEntries(entries.map(([key]) => [key, fields.get(key) === "yes"])) as ScreeningInput;
    setBusy(true);
    setError("");
    try {
      apiData(await browserApi.POST("/profiles/{profile_id}/screening", { params: { path: { profile_id: id } }, body }));
      await onSaved();
    } catch (failure) {
      setError(errorText(failure, t.error));
    } finally {
      setBusy(false);
    }
  }
  return <section className="panel narrow flow">
    <h1>{t.screening.title}</h1>
    <p className="muted">{t.screening.hint}</p>
    <form className="flow" onSubmit={submit}>
      {entries.map(([key, label]) => <fieldset className="question" key={key}>
        <legend>{label}</legend>
        <div className="checks">
          <label className="check"><input type="radio" name={key} value="yes" required />{t.screening.yes}</label>
          <label className="check"><input type="radio" name={key} value="no" required />{t.screening.no}</label>
        </div>
      </fieldset>)}
      {error && <Notice status="alert">{error}</Notice>}
      <button className="button" disabled={busy}>{busy ? t.loading : t.screening.action}</button>
    </form>
  </section>;
}
