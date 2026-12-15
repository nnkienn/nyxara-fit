import { activityHistory } from "../../../../../../packages/shared/src/copy/workout";
import { useCallback, useEffect, useState } from "react";
import { useFocusEffect } from "expo-router";
import AsyncStorage from "expo-sqlite/kv-store";
import { View, useWindowDimensions } from "react-native";
import { apiData, simpleActivity, type components } from "@nyxara-fit/shared";
import { nativeApi, nativeError, storedSession } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button, ButtonSurface, Icon, Notice, useFitStyles } from "@/components/ui/primitives";
import { Text, TextInput } from "@/components/ui/typography";
import { useFitAppearance } from "@/components/ui/appearance";
import { JournalSheet } from "@/modules/journal/components/journal-sheet";
import { ProgressRing } from "@/modules/journal/components/nutrition-summary";
import { WorkoutChoice } from "./workout-controls";

type Activity = components["schemas"]["ActivityEntry"];

// nnkienn: ghi vận động tự do và xem các lần ghi hôm nay trong Expo Go
export function FreeActivity({ onChange, today, report, simple = false, back }: {
  onChange?: () => void;
  report?: components["schemas"]["ActivityReport"];
  today?: string;
} & ({ simple: true; back: () => void } | { simple?: false; back?: never })) {
  const { t, easy, locale } = useLanguage();
  const styles = useFitStyles();
  const { theme } = useFitAppearance();
  const { fontScale } = useWindowDimensions();
  const copy = t.freeActivity;
  const number = new Intl.NumberFormat(locale);
  const [entries, setEntries] = useState<Activity[]>();
  const [explain, setExplain] = useState(false);
  const [open, setOpen] = useState(simple);
  const [summary, setSummary] = useState<components["schemas"]["ActivityDay"]>();
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState("");
  const daily = !!today;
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
  // nnkienn: làm mới tổng sau khi ghi hoặc xóa, không chặn mở biểu mẫu
  useFocusEffect(useCallback(() => {
    if (!daily && !report?.current.totals.activity_minutes) return;
    const controller = new AbortController();
    const { signal } = controller;
    setLoadError("");
    setSummary(undefined);
    setEntries(undefined);
    const request = report ? nativeApi.GET("/activity-logs", {
      params: { query: { day: report.current.start_day, through: report.current.through_day } }, signal,
    }).then(apiData).then(items => { if (!signal.aborted) setEntries(items); })
      : nativeApi.GET("/activity-logs/today", { signal }).then(apiData).then(result => {
        if (!signal.aborted) setSummary(result);
      });
    void request.catch((failure: unknown) => {
      if (!signal.aborted) setLoadError(nativeError(failure, t));
    });
    return () => controller.abort();
  }, [attempt, daily, today, report, t]));
  const logs = daily ? summary?.entries : entries;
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
    return () => { active = false; setTimerKey(""); setStarted(0); };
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
        if (!daily) {
          setEntries(apiData(await nativeApi.GET("/activity-logs")));
        }
        setExplain(false);
        setOpen(true);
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
        if (!daily && !simple) setEntries([saved, ...(entries ?? [])]);
        if (!simple) setOpen(false);
        setMinutes("");
        setName("");
        setTimed(false);
        setIntensity(null);
      } else {
        apiData(await nativeApi.DELETE("/activity-logs/{entry_id}", { params: { path: { entry_id: action.id } } }));
        if (!daily) setEntries(entries?.filter(item => item.id !== action.id));
      }
      if (daily) setAttempt(n => n + 1);
      onChange?.();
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

  if (report) {
    const days = activityHistory(report, entries, t, locale);
    const row = { flexDirection: "row", alignItems: "center", gap: 8 } as const;
    return <View style={styles.panel}>
      <View style={row}><Icon name="history" color={theme.primaryStrong} />
        <Text accessibilityRole="header" style={[styles.header, { flex: 1 }]}>{copy.history}</Text></View>
      {!days.length && <Text style={styles.muted}>{copy.noRecent}</Text>}
      {!!error && <Notice text={error} alert />}
      {!!loadError && <><Notice text={loadError} alert />
        <Button title={t.retry} onPress={() => setAttempt(n => n + 1)} variant="secondary" /></>}
      {days.map(({ day, date, workout, minutes, activities }) => <View key={day} style={[styles.divider, { gap: 8 }]}>
        <Text accessibilityRole="header" style={styles.muted}>{date}</Text>
        {workout && <View style={row}><Icon name="workout" color={theme.primary} />
          <Text style={[styles.body, { flex: 1 }]}>{workout[0]}</Text>
          <Text style={[styles.body, { color: theme.primaryStrong, fontWeight: "700" }]}>{workout[1]}</Text></View>}
        {!!minutes && <View style={row}><Icon name="history" color={theme.water} />
          <Text style={[styles.body, { flex: 1 }]}>{t.workout.weekOther}</Text>
          <Text style={[styles.body, { color: theme.waterStrong, fontWeight: "700" }]}>{minutes}</Text></View>}
        {!!minutes && !activities && !loadError && <Text style={styles.muted}>{t.loading}</Text>}
        {activities?.map(({ entry, name, duration, detail }) => <View key={entry.id} style={[row, { paddingLeft: 30 }]}>
          <View style={{ flex: 1 }}><Text style={styles.body}>{name} · {duration}</Text>
            {!!detail && <Text style={styles.muted}>{detail}</Text>}</View>
          <ButtonSurface style={styles.iconButton} disabled={busy} onPress={() => void remove(entry)}
            accessibilityLabel={t.journal.remove + " " + name + ", " + duration + ", " + date}>
            <Icon name="trash" color={theme.muted} size={19} />
          </ButtonSurface>
        </View>)}
      </View>)}
      {dialog}
    </View>;
  }

  const text = simple ? styles.simpleBody : styles.body;
  const input = [styles.input, simple && styles.simpleInput];
  const row = { flexDirection: "row", flexWrap: "wrap", gap: 8 } as const;
  // nnkienn: lựa chọn gọn cho thẻ hôm nay, giữ nút chữ lớn ở chế độ Đơn giản
  function choice(label: string, checked: boolean, onPress: () => void) {
    if (simple) return <WorkoutChoice key={label} label={label} checked={checked} large={simple}
      disabled={busy} onPress={onPress} />;
    return <ButtonSurface key={label} accessibilityRole="radio" accessibilityState={{ checked }} disabled={busy}
      onPress={onPress} style={[{ minHeight: 44, minWidth: "21%", flexGrow: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: 8,
        borderWidth: 1.5, borderColor: "transparent", borderRadius: 14, backgroundColor: theme.surface }, checked && styles.controlSelected]}>
      <Text style={styles.body}>{label}</Text>
    </ButtonSurface>;
  }
  const label = simple ? text : [text, { fontWeight: "600" as const }];
  const fields = <>
    <Text accessibilityRole="header" style={label}>{simple ? copy.kind : copy.activityType}</Text>
    <View accessibilityRole="radiogroup" accessibilityLabel={copy.kind} style={simple ? { gap: 8 } : row}>
      {kinds.map(value => choice(copy.kinds[value], kind === value, () => { setKind(value); setIntensity(null); }))}
    </View>
    {kind === "other" && <>
      <Text style={text}>{copy.name}</Text>
      <TextInput style={input} accessibilityLabel={copy.name} maxLength={60} editable={!busy} value={name} onChangeText={setName} />
    </>}
    <Text style={label}>{copy.duration}</Text>
    <View style={simple ? { gap: 12 } : row}>
      <TextInput style={[input, !simple && { flexGrow: 1, flexBasis: 96 }]} accessibilityLabel={copy.duration} keyboardType="number-pad"
        editable={!busy && !started} value={minutes} onChangeText={value => { setMinutes(value); setTimed(false); }} />
      {(!minutes || !!started) && <Button title={started ? elapsed + " · " + copy.stopTimer : copy.startTimer}
        large={simple} leadingIcon={simple ? undefined : "history"} variant="secondary" disabled={busy || !timerKey} onPress={toggleTimer} />}
    </View>
    {timed && <Text style={text}>{copy.checkTime}</Text>}
    <Text style={label}>{copy.intensity}{optional && ` (${copy.optional})`}</Text>
    <View accessibilityRole="radiogroup" accessibilityLabel={copy.intensity} style={simple ? { gap: 8 } : row}>
      {levels.map(level => choice(level ? simple ? copy.levels[level] : copy.shortLevels[level] : copy.clear,
        intensity === level, () => setIntensity(level)))}
    </View>
    {!simple && intensity && <Text style={styles.muted}>{copy.levels[intensity]}</Text>}
    {!simple && !optional && <>
      <ButtonSurface accessibilityState={{ expanded: explain }} onPress={() => setExplain(!explain)}
        style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Text style={styles.muted}>{copy.aboutEstimate}</Text>
        <Icon name="chevronDown" size={16} color={theme.muted} style={{ transform: [{ rotate: explain ? "180deg" : "0deg" }] }} />
      </ButtonSurface>
      {explain && <Text style={styles.muted}>{copy.reference[kind]} {copy.cap}</Text>}
    </>}
  </>;
  const footer = <>
    {!!error && <Notice text={error} alert large={simple} />}
    {(!simple || (!!minutes && !started)) && <Button title={copy.save} large={simple}
      disabled={!body || busy || !!started} onPress={() => void update("save")} />}
  </>;

  return <View style={daily ? styles.panel : { gap: 12 }}>
    {daily && <>
      <Text accessibilityRole="header" style={styles.header}>{copy.today}</Text>
      {loadError ? <><Notice text={loadError} alert />
        <Button variant="secondary" title={t.retry} onPress={() => setAttempt(n => n + 1)} /></>
        : summary ? <>
          <View style={[row, { alignItems: "center", gap: 16 }]} accessibilityLiveRegion="polite">
            <ProgressRing fraction={summary.progress}>
              {fontScale <= 1.2 ? <>
                <Text style={styles.title}>{number.format(summary.minutes)}</Text>
                <Text style={styles.muted}>{copy.minuteUnit}</Text>
              </> : <Icon name="workout" color={theme.primaryStrong} />}
            </ProgressRing>
            <View style={{ flexGrow: 1, flexBasis: 128, gap: 4 }}>
              {fontScale > 1.2 && <Text style={styles.header}>{copy.minutes.replace("{count}", number.format(summary.minutes))}</Text>}
              <View style={row}><Icon name="flame" color={theme.primaryStrong} /><Text style={styles.muted}>{copy.energy}</Text></View>
              <Text style={styles.header}>
                {summary.estimated_kcal == null ? "—" : number.format(summary.estimated_kcal)} {t.plan.calorieUnit}
              </Text>
              <Text style={styles.muted}>{summary.progress === 1 ? copy.active : copy.goal.replace("{count}", number.format(summary.goal_minutes))}</Text>
            </View>
          </View>
          {summary.partial && <Text style={styles.muted}>{copy.partial}</Text>}
        </> : <Text style={styles.muted}>{t.loading}</Text>}
    </>}
    {!simple && <Button title={copy.open}
      leadingIcon="plus" variant="secondary" disabled={busy}
      onPress={() => void update("open")} />}
    {!!error && !open && <Notice text={error} alert />}
    {back ? <>
      {fields}
      {footer}
      <Button title={easy.back} large variant="secondary" disabled={busy} onPress={back} />
    </> : open && <JournalSheet title={copy.open} locked={busy} footer={footer}
      close={() => { setOpen(false); setError(""); }}>
      {fields}
    </JournalSheet>}
    {logs && logs.length > 0 && <>
      {!daily && <Text accessibilityRole="header" style={styles.header}>{copy.today}</Text>}
      {logs.map(entry => <View style={styles.divider} key={entry.id}>
        <Text style={styles.body}>{entry.name ?? copy.kinds[entry.kind]} · {copy.minutes.replace("{count}", number.format(entry.minutes))}</Text>
        {entry.estimated_kcal != null && <Text style={styles.muted}>{copy.estimate.replace("{count}", number.format(entry.estimated_kcal))}</Text>}
        <Button title={t.journal.remove} variant="destructive" disabled={busy} onPress={() => void remove(entry)} />
      </View>)}
    </>}
    {dialog}
  </View>;
}
