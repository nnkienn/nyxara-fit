import type { components } from "./api/generated";
import type { InterfaceCopy } from "./copy/english";

type HealthInput = components["schemas"]["HealthProfileInput"];
type HealthOptions = components["schemas"]["HealthOptions"];
type Profile = NonNullable<components["schemas"]["HealthStatus"]["health"]>;
type TextField = keyof Omit<HealthInput, "timezone" | "equipment" | "painful_joints">;
type ListField = "equipment" | "painful_joints";
export type ProfileDraft = Record<TextField, string> & Record<ListField, string[]>;

// nnkienn: thứ tự và nhóm câu hỏi giống nhau trên web và app
const profileSteps = [
  { id: "goal", fields: ["goal", "goal_note"] },
  { id: "experience", fields: ["level", "activity_level"] },
  { id: "place", fields: ["setting", "setting_note", "equipment"] },
  { id: "schedule", fields: ["sessions_per_week", "preferred_time"] },
  { id: "body", fields: ["sex", "birth_date", "height_cm", "weight_kg"] },
  { id: "comfort", fields: ["painful_joints", "tech_comfort"] },
] as const;

export type ProfileField = (typeof profileSteps)[number]["fields"][number];
type ProfileStep = { id: (typeof profileSteps)[number]["id"]; fields: readonly ProfileField[] };

// nnkienn: chế độ Đơn giản chỉ hỏi một việc trên mỗi màn, giữ mô tả cạnh lựa chọn Khác
export function profileWizardSteps(simple: boolean): readonly ProfileStep[] {
  if (!simple) return profileSteps;
  return profileSteps.flatMap<ProfileStep>(step => {
    if (step.id === "goal") return [step];
    if (step.id === "place") return [
      { id: step.id, fields: ["setting", "setting_note"] },
      { id: step.id, fields: ["equipment"] },
    ];
    return step.fields.map(field => ({ id: step.id, fields: [field] }));
  });
}

export const profileFieldLabels = {
  sex: "sex", birth_date: "birthDate", height_cm: "height", weight_kg: "weight",
  activity_level: "activity", goal: "goal", setting: "setting", equipment: "equipment",
  painful_joints: "pain", level: "level", sessions_per_week: "sessionCount",
  preferred_time: "preferredTime", tech_comfort: "techComfort", goal_note: "goalNote", setting_note: "settingNote",
} as const satisfies Record<ProfileField, keyof InterfaceCopy["profileForm"]>;

// nnkienn: hiển thị cùng tóm tắt hồ sơ trên web và app
export function planReviewDetails(t: InterfaceCopy, profile: Profile) {
  const copy = t.profileForm;
  return [
    { label: copy.goal, value: profile.goal_note || copy.goals[profile.goal] },
    { label: copy.setting, value: profile.setting_note || copy.settings[profile.setting] },
    { label: copy.sessionCount, value: profile.sessions_per_week },
  ];
}

// nnkienn: sử dụng đúng nhãn đã dịch kết hợp phạm vi lựa chọn do backend cấp
export function profileChoices(
  t: InterfaceCopy,
  field: ProfileField,
  options?: HealthOptions,
): Record<string, string> | undefined {
  const copy = t.profileForm;
  switch (field) {
    case "goal": {
      const labels: Record<string, string> = { ...copy.goals, other: copy.other };
      const keys = options?.goal_choices ?? ["lose_fat", "gain_muscle", "maintain", "stay_healthy", "other"];
      return Object.fromEntries(keys.map(key => [key, labels[key] ?? key]));
    }
    case "level": return copy.levels;
    case "activity_level": return copy.activities;
    case "setting": return copy.settings;
    case "equipment": return copy.gear;
    case "painful_joints": return copy.joints;
    case "sex": return copy.sexOptions;
    case "sessions_per_week": {
      const min = options?.sessions_min ?? 1;
      const max = options?.sessions_max ?? 7;
      const items: [string, string][] = [];
      for (let n = min; n <= max; n++) items.push([String(n), String(n)]);
      return Object.fromEntries(items);
    }
    case "tech_comfort": return { ...copy.techOptions, "": t.coach.decideLater };
  }
}

// nnkienn: mở ô mô tả khi mục tiêu hoặc nơi tập cần thông tin riêng
export function profileFieldVisible(draft: ProfileDraft, field: ProfileField): boolean {
  if (field === "goal_note") return draft.goal === "other";
  if (field === "setting_note") return draft.setting === "other" || draft.setting === "park";
  return true;
}

// nnkienn: khôi phục dữ liệu đã lưu dùng thẳng display_goal và mặc định từ backend
export function profileDraft(previous?: Profile | null, options?: HealthOptions): ProfileDraft {
  return {
    sex: previous?.sex ?? "", birth_date: previous?.birth_date ?? "",
    height_cm: String(previous?.height_cm ?? ""), weight_kg: String(previous?.weight_kg ?? ""),
    activity_level: previous?.activity_level ?? "",
    goal: previous?.display_goal ?? previous?.goal ?? "",
    setting: previous?.setting ?? "", equipment: previous?.equipment ?? [],
    goal_note: previous?.goal_note ?? "", setting_note: previous?.setting_note ?? "",
    painful_joints: previous?.painful_joints ?? [], level: String(previous?.level ?? ""),
    sessions_per_week: String(previous?.sessions_per_week ?? options?.default_sessions_per_week ?? 3),
    preferred_time: previous?.preferred_time?.slice(0, 5) ?? "",
    tech_comfort: previous?.tech_comfort ?? "",
  };
}

// nnkienn: kiểm tra định dạng ngày ISO và so với ngày server khi có
function validBirthDate(value: string, today?: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(date.getTime()) || !date.toISOString().startsWith(value)) return false;
  return today ? value <= today : true;
}

// nnkienn: kiểm tra đầu vào cơ bản của bước hiện tại dùng biên số từ HealthOptions backend
export function invalidProfileFields(
  draft: ProfileDraft,
  fields: readonly ProfileField[],
  options?: HealthOptions,
  today?: string,
): ProfileField[] {
  const minHeight = options?.height_cm_min ?? 120;
  const maxHeight = options?.height_cm_max ?? 220;
  const minWeight = options?.weight_kg_min ?? 30;
  const maxWeight = options?.weight_kg_max ?? 250;
  return fields.filter(field => {
    if (!profileFieldVisible(draft, field)) return false;
    const value = draft[field];
    switch (field) {
      case "equipment": case "painful_joints": case "tech_comfort": return false;
      case "birth_date": return !validBirthDate(draft.birth_date, today);
      case "height_cm": return !(Number(value) >= minHeight && Number(value) <= maxHeight);
      case "weight_kg": return !(Number(value) >= minWeight && Number(value) <= maxWeight);
      case "preferred_time": return !!value && !/^([01]\d|2[0-3]):[0-5]\d$/.test(draft.preferred_time);
      case "goal_note": return !draft.goal_note.trim();
      case "setting_note": return draft.setting === "other" && !draft.setting_note.trim();
      default: return !value;
    }
  });
}

// nnkienn: chỉ đúng thông tin cần sửa thay vì trả lỗi chung chung
export function profileFieldError(t: InterfaceCopy, field: ProfileField): string {
  switch (field) {
    case "birth_date": return t.coach.wrongDate;
    case "height_cm": return t.coach.wrongHeight;
    case "weight_kg": return t.coach.wrongWeight;
    case "preferred_time": return t.coach.wrongTime;
    case "goal_note": return t.profileForm.missingGoalNote;
    case "setting_note": return t.profileForm.missingSettingNote;
    default: return t.coach.chooseAnswer;
  }
}

// nnkienn: gửi nguyên goal (gồm "other") và ghi chú để backend tự chuẩn hóa
export function profileRequest(draft: ProfileDraft, previous?: Profile | null): HealthInput {
  return {
    ...draft,
    sex: draft.sex as HealthInput["sex"],
    height_cm: Number(draft.height_cm), weight_kg: Number(draft.weight_kg),
    goal: draft.goal as HealthInput["goal"],
    activity_level: draft.activity_level as HealthInput["activity_level"],
    setting: draft.setting as HealthInput["setting"], painful_joints: draft.painful_joints as HealthInput["painful_joints"],
    goal_note: draft.goal_note.trim() || null,
    setting_note: draft.setting_note.trim() || null,
    level: Number(draft.level), sessions_per_week: Number(draft.sessions_per_week),
    preferred_time: draft.preferred_time || null, timezone: previous?.timezone,
    tech_comfort: (draft.tech_comfort || null) as HealthInput["tech_comfort"],
  };
}
