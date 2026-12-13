import type { components } from "../api/generated";
import { doseText, loadChangeText } from "../plan-edits";
import { setList } from "../workout-clock";
import type { InterfaceCopy } from "./english";

type Schema = components["schemas"];

// nnkienn: cùng đơn vị trong buổi tập, lịch tuần và bản xem trước
export function doseLabel(t: InterfaceCopy, n: Intl.NumberFormat, target: Schema["Prescription"] | Schema["InitialLoadInput"], simple = false) {
  if ("hold_seconds" in target && target.hold_seconds) {
    return t.workout.timedDose.replace("{sets}", n.format(target.sets)).replace("{seconds}", n.format(target.hold_seconds));
  }
  return doseText(t, n, target, simple);
}

// nnkienn: hiển thị đúng quyết định theo giây của máy chủ
export function changeLabel(t: InterfaceCopy, n: Intl.NumberFormat, change: Schema["LoadChange"]) {
  const { action, next } = change.decision;
  if (!next.hold_seconds || action === "swap") return loadChangeText(t, n, change);
  const label = t.workout.decisions[action] + " · " + doseLabel(t, n, change.previous);
  return action === "hold" ? label : label + " → " + doseLabel(t, n, next);
}

// nnkienn: số thực tế cho kỷ lục và từng mốc trên biểu đồ
export function resultLabel(t: InterfaceCopy, n: Intl.NumberFormat, entry: Schema["PersonalRecord"] | Schema["ExercisePoint"] | Schema["SetLog"]) {
  if (entry.seconds != null) return t.workout.seconds.replace("{count}", n.format(entry.seconds));
  const weight = entry.weight_kg == null ? "" : t.planEdit.weightValue.replace("{weight}", n.format(entry.weight_kg)) + " × ";
  return weight + t.workout.recordReps.replace("{count}", n.format(entry.reps!));
}

// nnkienn: hiển thị lại đúng đơn vị của từng lượt
export function previousLabel(t: InterfaceCopy, n: Intl.NumberFormat, sets: Schema["SetLog"][]) {
  return sets[0]?.seconds ? sets.map(entry => resultLabel(t, n, entry)).join(" · ") : setList(t, n, sets);
}

// nnkienn: tổng kết dùng dữ liệu hai lượt tập theo giây đã được máy chủ so sánh
export function highlightLabel(t: InterfaceCopy, n: Intl.NumberFormat, result: Schema["WorkoutCompletion"], message: string) {
  const h = result.highlight;
  if (h.kind !== "beat_previous" || !h.sets?.[0]?.seconds || !h.previous_sets) return message;
  return t.workout.highlights.beat_previous.replace("{name}", h.name_vi ?? "") + " " +
    previousLabel(t, n, h.previous_sets) + " → " + previousLabel(t, n, h.sets);
}
