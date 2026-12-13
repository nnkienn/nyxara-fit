import { useEffect, useState } from "react";
import AsyncStorage from "expo-sqlite/kv-store";
import { View } from "react-native";
import { apiData, simpleActivity, type components } from "@nyxara-fit/shared";
import { nativeApi, nativeError, storedSession } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button, Notice, useFitStyles } from "@/components/ui/primitives";
import { Text, TextInput } from "@/components/ui/typography";
import { WorkoutChoice } from "./workout-controls";

type Activity = components["schemas"]["ActivityEntry"];

// nnkienn: ghi vận động tự do và xem các lần ghi hôm nay trong Expo Go
export function FreeActivity({ onChange, simple = false, back }: {
  onChange: () => void;
} & ({ simple: true; back: () => void } | { simple?: false; back?: never })) {
  const { t, easy, locale } = useLanguage();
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
  const { kinds, levels, body } = simpleActivity(t, kind, minutes, intensity, name);
  const [timerKey, setTimerKey] = useState("");
  const [started, setStarted] = useState(0);
  const [now, setNow] = useState(0);
  const [timed, setTimed] = useState(false);
  const open = simple || !!entries;
  const seconds = Math.max(0, Math.floor((now - started) / 1000));
  const elapsed = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");

  useEffect(() => {
    if (!open) return;
    let active = true;
    // nnkienn: khôi phục mốc giờ riêng của hồ sơ khi mở lại biểu mẫu
    async function restore() {
      try {
        const session = await storedSession();
        if (!session) return;
        const id = session.profile_id;
        const key = `fit-activity:${id}:started_at`;
        const value = Number(await AsyncStorage.getItem(key));
        if (active) {
          setTimerKey(key);
          setStarted(Number.isFinite(value) && value > 0 ? value : 0);
          setNow(Date.now());
        }
      } catch {
        if (active) setError(copy.timerError);
      }
    }
    void restore();
    return () => { active = false; setTimerKey(""); };
  }, [open, copy.timerError]);

  useEffect(() => {
    if (!open || !started) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [open, started]);

  // nnkienn: tính từ giờ thực để tính cả thời gian tắt màn hình
  async function toggleTimer() {
    if (!timerKey || busy) return;
    const time = Date.now();
    setBusy(true);
    setError("");
    try {
      if (started) {
        await AsyncStorage.removeItem(timerKey);
        setMinutes(String(Math.max(1, Math.round((time - started) / 60000))));
        setStarted(0);
        setTimed(true);
      } else {
        await AsyncStorage.setItem(timerKey, String(time));
        setNow(time);
        setStarted(time);
        setTimed(false);
      }
    } catch {
      setStarted(0);
      setError(copy.timerError);
    } finally {
      setBusy(false);
    }
  }

  const optional = kind === "pickleball" || kind === "other";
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
        if (!body || started) return;
        const description = `${body.name ?? copy.kinds[kind]} · ${copy.minutes.replace("{count}", number.format(body.minutes))}`;
        if (simple && await confirm({
          title: easy.freeActivity.confirm, detail: description, large: true,
          actionLabel: copy.save, cancelLabel: t.journal.cancel,
        }) !== "confirmed") return;
        const saved = apiData(await nativeApi.POST("/activity-logs", { body }));
        if (!simple) setEntries([saved, ...(entries ?? [])]);
        setMinutes("");
        setName("");
        setTimed(false);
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

  const text = simple ? styles.simpleBody : styles.body;
  const input = [styles.input, simple && styles.simpleInput];
  return <>
    {!simple && <Button title={open ? copy.close : copy.open} variant="secondary" disabled={busy}
      onPress={() => { if (entries) { setEntries(undefined); setError(""); } else void update("open"); }} />}
    {!!error && <Notice text={error} alert large={simple} />}
    {open && <View style={simple ? { gap: 12 } : styles.panel}>
      <Text accessibilityRole="header" style={simple ? text : styles.header}>{copy.kind}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={copy.kind} style={{ gap: 8 }}>
        {kinds.map(value => <WorkoutChoice key={value} label={copy.kinds[value]} checked={kind === value}
          large={simple} disabled={busy} onPress={() => { setKind(value); setIntensity(null); }} />)}
      </View>
      {kind === "other" && <>
        <Text style={text}>{copy.name}</Text>
        <TextInput style={input} accessibilityLabel={copy.name} maxLength={60} editable={!busy} value={name} onChangeText={setName} />
      </>}
      <Text style={text}>{copy.duration}</Text>
      <TextInput style={input} accessibilityLabel={copy.duration} keyboardType="number-pad"
        editable={!busy && !started} value={minutes} onChangeText={value => { setMinutes(value); setTimed(false); }} />
      {timed && <Text style={text}>{copy.checkTime}</Text>}
      {(!minutes || !!started) && <Button title={started ? elapsed + " · " + copy.stopTimer : copy.startTimer}
        large={simple} variant="secondary" disabled={busy || !timerKey} onPress={toggleTimer} />}
      <Text style={text}>{copy.intensity}{optional && ` (${copy.optional})`}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={copy.intensity} style={{ gap: 8 }}>
        {levels.map(level => <WorkoutChoice key={level ?? "none"} label={level ? copy.levels[level] : copy.clear}
          checked={intensity === level} large={simple} disabled={busy} onPress={() => setIntensity(level)} />)}
      </View>
      {!simple && !optional && <Text style={styles.muted}>{copy.reference[kind]} {copy.cap}</Text>}
      {(!simple || (!!minutes && !started)) && <Button title={copy.save} large={simple}
        disabled={!body || busy || !!started} onPress={() => void update("save")} />}
      {back && <Button title={easy.back} large variant="secondary" disabled={busy} onPress={back} />}
      {entries && <>
        <Text accessibilityRole="header" style={styles.header}>{copy.today}</Text>
        {!entries.length && <Text style={styles.muted}>{copy.empty}</Text>}
        {entries.map(entry => <View style={styles.divider} key={entry.id}>
          <Text style={styles.body}>{entry.name ?? copy.kinds[entry.kind]} · {copy.minutes.replace("{count}", number.format(entry.minutes))}</Text>
          {entry.estimated_kcal != null && <Text style={styles.muted}>{copy.estimate.replace("{count}", number.format(entry.estimated_kcal))}</Text>}
          <Button title={t.journal.remove} variant="destructive" disabled={busy} onPress={() => void remove(entry)} />
        </View>)}
      </>}
      {dialog}
    </View>}
  </>;
}
