import { useState } from "react";
import { View } from "react-native";
import { apiData, type components } from "@nyxara-fit/shared";
import { nativeApi, nativeError } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button, ButtonSurface, Notice, useFitStyles } from "@/components/ui/primitives";
import { Text, TextInput } from "@/components/ui/typography";
import { WorkoutChoice } from "./workout-controls";

type Activity = components["schemas"]["ActivityEntry"];

// nnkienn: ghi vận động tự do và xem các lần ghi hôm nay trong Expo Go
export function FreeActivity({ onChange }: { onChange: () => void }) {
  const { t, locale } = useLanguage();
  const styles = useFitStyles();
  const copy = t.freeActivity;
  const number = new Intl.NumberFormat(locale);
  const [entries, setEntries] = useState<Activity[]>();
  const [kind, setKind] = useState<Activity["kind"]>("walking");
  const [intensity, setIntensity] = useState<Activity["intensity"]>(null);
  const [minutes, setMinutes] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirm, dialog] = useConfirmDialog();
  const optional = kind === "pickleball" || kind === "other";
  const valid = /^\d{1,3}$/.test(minutes) && Number(minutes) >= 1 && Number(minutes) <= 600
    && (optional || intensity != null) && (kind !== "other" || !!name.trim());

  // nnkienn: lấy ngày của hồ sơ từ backend, chỉ cập nhật sau khi ghi thành công
  async function update(action: "open" | "save" | Activity) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (action === "open") {
        setEntries(apiData(await nativeApi.GET("/activity-logs")));
        return;
      }
      if (action === "save") {
        const saved = apiData(await nativeApi.POST("/activity-logs", { body: {
          kind, intensity, minutes: Number(minutes), name: kind === "other" ? name.trim() : null,
        } }));
        setEntries([saved, ...(entries ?? [])]);
        setMinutes("");
        setName("");
        setIntensity(null);
      } else {
        apiData(await nativeApi.DELETE("/activity-logs/{entry_id}", { params: { path: { entry_id: action.id } } }));
        setEntries(entries?.filter(item => item.id !== action.id));
      }
      onChange();
    } catch (failure) {
      setError(nativeError(failure, t));
    } finally {
      setBusy(false);
    }
  }

  // nnkienn: xác nhận tên và số phút của lần ghi cần xóa
  async function remove(entry: Activity) {
    const result = await confirm({
      title: copy.confirm, actionLabel: t.journal.remove, cancelLabel: t.journal.cancel, destructive: true,
      detail: `${entry.name ?? copy.kinds[entry.kind]} · ${copy.minutes.replace("{count}", number.format(entry.minutes))}`,
    });
    if (result === "confirmed") await update(entry);
  }

  return <>
    <Button title={entries ? copy.close : copy.open} variant="secondary" disabled={busy}
      onPress={() => { if (entries) { setEntries(undefined); setError(""); } else void update("open"); }} />
    {!!error && <Notice text={error} alert />}
    {entries && <View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.header}>{copy.kind}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {(Object.keys(copy.kinds) as Activity["kind"][]).map(value =>
          <ButtonSurface key={value} accessibilityLabel={copy.kinds[value]} accessibilityState={{ selected: kind === value }}
            style={[styles.button, kind === value ? styles.primary : styles.secondary]}
            disabled={busy} onPress={() => { setKind(value); setIntensity(null); }}>
            <Text style={[styles.buttonText, kind === value ? styles.primaryText : styles.secondaryText]}>{copy.kinds[value]}</Text>
          </ButtonSurface>)}
      </View>
      {kind === "other" && <>
        <Text style={styles.body}>{copy.name}</Text>
        <TextInput style={styles.input} accessibilityLabel={copy.name} maxLength={60} editable={!busy} value={name} onChangeText={setName} />
      </>}
      <Text style={styles.body}>{copy.duration}</Text>
      <TextInput style={styles.input} accessibilityLabel={copy.duration} keyboardType="number-pad"
        editable={!busy} value={minutes} onChangeText={setMinutes} />
      <Text style={styles.body}>{copy.intensity}{optional && ` (${copy.optional})`}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={copy.intensity} style={{ gap: 8 }}>
        {(Object.keys(copy.levels) as (keyof typeof copy.levels)[]).map(level =>
          <WorkoutChoice key={level} label={copy.levels[level]} checked={intensity === level}
            large={false} disabled={busy} onPress={() => setIntensity(level)} />)}
      </View>
      {optional && intensity && <Button title={copy.clear} variant="secondary" disabled={busy} onPress={() => setIntensity(null)} />}
      {!optional && <Text style={styles.muted}>{copy.reference[kind]} {copy.cap}</Text>}
      <Button title={copy.save} disabled={!valid || busy} onPress={() => void update("save")} />
      <Text accessibilityRole="header" style={styles.header}>{copy.today}</Text>
      {!entries.length && <Text style={styles.muted}>{copy.empty}</Text>}
      {entries.map(entry => <View style={styles.divider} key={entry.id}>
        <Text style={styles.body}>{entry.name ?? copy.kinds[entry.kind]} · {copy.minutes.replace("{count}", number.format(entry.minutes))}</Text>
        {entry.estimated_kcal != null && <Text style={styles.muted}>{copy.estimate.replace("{count}", number.format(entry.estimated_kcal))}</Text>}
        <Button title={t.journal.remove} variant="destructive" disabled={busy} onPress={() => void remove(entry)} />
      </View>)}
      {dialog}
    </View>}
  </>;
}
