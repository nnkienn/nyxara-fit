import { useCallback, useEffect, useState } from "react";
import { useFocusEffect } from "expo-router";
import AsyncStorage from "expo-sqlite/kv-store";
import { View, useWindowDimensions } from "react-native";
import {
  activityHistory, activityKindIcons, activityLevelHint,
  apiData, simpleActivity, type components,
} from "@nyxara-fit/shared";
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
type ActivityOptions = components["schemas"]["ActivityOptions"];

let cachedActivityOptions: ActivityOptions | undefined;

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
  const [open, setOpen] = useState(simple);
  const [summary, setSummary] = useState<components["schemas"]["ActivityDay"]>();
  const [fetchedOptions, setFetchedOptions] = useState<ActivityOptions | undefined>(() => cachedActivityOptions);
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
  const options = summary?.options ?? fetchedOptions ?? {};
  const { kinds, levels, optional, requiresName, body } = simpleActivity(options, kind, minutes, intensity, name);
  const minutePresets = options.minute_presets ?? [];
  const intensities = options.intensities ?? [];
  const maxNameLength = options.max_name_length ?? 60;
  const [timerKey, setTimerKey] = useState("");
  const [started, setStarted] = useState(0);
  const [now, setNow] = useState(0);
  const [timed, setTimed] = useState(false);
  const [showAllDays, setShowAllDays] = useState(false);
  const [expandedHistoryDays, setExpandedHistoryDays] = useState<Record<string, boolean>>({});
  const [showAllLogs, setShowAllLogs] = useState(false);
  const previewLimit = 3;

  // nnkienn: tải tùy chọn vận động từ backend khi mở biểu mẫu mà chưa có sẵn trong summary
  useEffect(() => {
    if (summary?.options) {
      cachedActivityOptions = summary.options;
      return;
    }
    if (!open || fetchedOptions) return;
    const controller = new AbortController();
    void nativeApi.GET("/activity-logs/options", { signal: controller.signal })
      .then(apiData)
      .then(next => {
        if (controller.signal.aborted) return;
        cachedActivityOptions = next;
        setFetchedOptions(next);
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) setError(nativeError(failure, t));
      });
    return () => controller.abort();
  }, [fetchedOptions, open, summary?.options, t]);

  // nnkienn: làm mới tổng trong ngày khi ở chế độ daily; chế độ report đọc thẳng day.activities từ báo cáo
  useFocusEffect(useCallback(() => {
    if (!daily) return;
    const controller = new AbortController();
    const { signal } = controller;
    setLoadError("");
    setSummary(undefined);
    void nativeApi.GET("/activity-logs/today", { signal }).then(apiData).then(result => {
      if (signal.aborted) return;
      if (result.options) cachedActivityOptions = result.options;
      setSummary(result);
    }).catch((failure: unknown) => {
      if (!signal.aborted) setLoadError(nativeError(failure, t));
    });
    return () => controller.abort();
  }, [attempt, daily, today, t]));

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

  // nnkienn: lấy ngày của hồ sơ từ backend, chỉ cập nhật sau khi ghi thành công
  async function update(action: "open" | "save" | Activity) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (action === "open") {
        if (!daily && !report) {
          setEntries(apiData(await nativeApi.GET("/activity-logs")));
        }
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
        if (!daily && !simple && !report) setEntries([saved, ...(entries ?? [])]);
        if (!simple) setOpen(false);
        setMinutes("");
        setName("");
        setTimed(false);
        setIntensity(null);
      } else {
        apiData(await nativeApi.DELETE("/activity-logs/{entry_id}", { params: { path: { entry_id: action.id } } }));
        if (!daily) setEntries(entries?.filter(item => item.id !== action.id));
      }
      if (daily || report) setAttempt(n => n + 1);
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

  const row = { flexDirection: "row", flexWrap: "wrap", gap: 8 } as const;
  const saveLabel = body && !started
    ? `${copy.save} · ${copy.minutes.replace("{count}", number.format(body.minutes))}`
    : copy.save;

  // nnkienn: giữ nguyên luồng Đơn giản với chữ lớn và nút tối đa 2 lựa chọn cuối màn
  const simpleFields = <>
    <Text accessibilityRole="header" style={styles.simpleBody}>{copy.kind}</Text>
    <View accessibilityRole="radiogroup" accessibilityLabel={copy.kind} style={{ gap: 8 }}>
      {kinds.map(value => <WorkoutChoice key={value} label={copy.kinds[value]} checked={kind === value}
        large disabled={busy} onPress={() => { setKind(value); setIntensity(null); }} />)}
    </View>
    {requiresName && <>
      <Text style={styles.simpleBody}>{copy.name}</Text>
      <TextInput style={[styles.input, styles.simpleInput]} accessibilityLabel={copy.name}
        maxLength={maxNameLength} editable={!busy} value={name} onChangeText={setName} />
    </>}
    <Text style={styles.simpleBody}>{copy.duration}</Text>
    <View style={{ gap: 12 }}>
      <TextInput style={[styles.input, styles.simpleInput]} accessibilityLabel={copy.duration} keyboardType="number-pad"
        editable={!busy && !started} value={minutes} onChangeText={value => { setMinutes(value); setTimed(false); }} />
      {(!minutes || !!started) && <Button title={started ? elapsed + " · " + copy.stopTimer : copy.startTimer}
        large variant="secondary" disabled={busy || !timerKey} onPress={toggleTimer} />}
    </View>
    {timed && <Text style={styles.simpleBody}>{copy.checkTime}</Text>}
    <Text style={styles.simpleBody}>{copy.intensity}{optional && ` (${copy.optional})`}</Text>
    <View accessibilityRole="radiogroup" accessibilityLabel={copy.intensity} style={{ gap: 8 }}>
      {levels.map(level => <WorkoutChoice key={level ?? "none"}
        label={level ? copy.levels[level] : copy.clear}
        checked={intensity === level} large disabled={busy} onPress={() => setIntensity(level)} />)}
    </View>
  </>;

  const simpleFooter = <>
    {!!error && <Notice text={error} alert large />}
    {!!minutes && !started && <Button title={copy.save} large
      disabled={!body || busy || !!started} onPress={() => void update("save")} />}
  </>;

  const sectionLabel = { color: theme.text, fontSize: 15, fontWeight: "700" as const };
  const tileBasis = fontScale > 1.25 ? "46%" : "30.5%";

  // nnkienn: biểu mẫu Ghi vận động chuẩn đồng bộ hệ Bình minh và thước 3 vạch của buổi tập
  const standardFields = <View style={{ gap: 18 }}>
    <View style={{ gap: 8 }}>
      <Text accessibilityRole="header" style={sectionLabel}>{copy.activityType}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={copy.activityType}
        style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {kinds.map(value => {
          const selected = kind === value;
          return <ButtonSurface key={value} accessibilityRole="radio" accessibilityState={{ checked: selected }}
            accessibilityLabel={copy.kinds[value]} disabled={busy}
            onPress={() => { setKind(value); setIntensity(null); }}
            style={{
              flexGrow: 1, flexBasis: tileBasis, minHeight: 76, alignItems: "center", justifyContent: "center",
              gap: 6, paddingVertical: 10, paddingHorizontal: 6, borderRadius: 16, borderWidth: 1.5,
              borderColor: selected ? theme.primary : theme.border,
              backgroundColor: selected ? theme.accent : theme.background,
            }}>
            <View style={{
              width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center",
              backgroundColor: selected ? theme.primary : theme.surface,
            }}>
              <Icon name={activityKindIcons[value]} size={19}
                color={selected ? theme.primaryText : theme.muted} />
            </View>
            <Text style={{
              fontSize: 13.5, fontWeight: "600", textAlign: "center",
              color: selected ? theme.accentText : theme.text,
            }}>{copy.kinds[value]}</Text>
          </ButtonSurface>;
        })}
      </View>
      {requiresName && <View style={{ gap: 6, marginTop: 4 }}>
        <Text style={sectionLabel}>{copy.name}</Text>
        <TextInput style={[styles.input, { borderRadius: 14, backgroundColor: theme.surface }]}
          accessibilityLabel={copy.name} maxLength={maxNameLength} editable={!busy} value={name} onChangeText={setName} />
      </View>}
    </View>

    <View style={{ gap: 8 }}>
      <Text accessibilityRole="header" style={sectionLabel}>{copy.duration}</Text>
      <View style={{
        gap: 10, padding: 12, borderRadius: 18,
        backgroundColor: theme.background, borderWidth: 1, borderColor: theme.border,
      }}>
        {started ? <View style={{
          flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12,
          padding: 10, borderRadius: 14, backgroundColor: theme.waterSurface,
          borderWidth: 1.5, borderColor: theme.waterSoft,
        }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View style={{
              width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center",
              backgroundColor: theme.surface,
            }}>
              <Icon name="history" size={18} color={theme.waterStrong} />
            </View>
            <Text style={{
              fontSize: 26, fontWeight: "700", color: theme.waterStrong, fontVariant: ["tabular-nums"],
            }}>{elapsed}</Text>
          </View>
          <ButtonSurface accessibilityRole="button" accessibilityLabel={copy.stopTimer}
            disabled={busy || !timerKey} onPress={toggleTimer}
            style={{
              minHeight: 44, paddingHorizontal: 18, borderRadius: 999,
              alignItems: "center", justifyContent: "center", backgroundColor: theme.waterStrong,
            }}>
            <Text style={{ color: theme.primaryText, fontSize: 15, fontWeight: "700" }}>{copy.stopTimer}</Text>
          </ButtonSurface>
        </View> : <>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            <View style={{
              flex: 1, minWidth: 132, flexDirection: "row", alignItems: "center", minHeight: 48,
              paddingHorizontal: 12, borderRadius: 14, borderWidth: 1.5,
              borderColor: theme.inputBorder, backgroundColor: theme.surface,
            }}>
              <TextInput
                style={{
                  flex: 1, minWidth: 48, paddingVertical: 8, color: theme.text,
                  fontSize: 19, fontWeight: "700", fontVariant: ["tabular-nums"],
                }}
                accessibilityLabel={copy.duration}
                keyboardType="number-pad"
                editable={!busy}
                value={minutes}
                onChangeText={value => { setMinutes(value); setTimed(false); }}
              />
              <Text style={{ color: theme.muted, fontSize: 14, fontWeight: "600" }}>{copy.minuteUnit}</Text>
            </View>
            <ButtonSurface accessibilityRole="button" accessibilityLabel={copy.startTimer}
              disabled={busy || !timerKey} onPress={toggleTimer}
              style={{
                flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
                minHeight: 48, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1.5,
                borderColor: theme.border, backgroundColor: theme.surface,
              }}>
              <Icon name="history" size={18} color={theme.waterStrong} />
              <Text style={{ color: theme.text, fontSize: 14.5, fontWeight: "600" }}>{copy.startTimer}</Text>
            </ButtonSurface>
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {minutePresets.map(preset => {
              const active = minutes === String(preset);
              const presetLabel = `${number.format(preset)} ${copy.minuteUnit}`;
              return <ButtonSurface key={preset} accessibilityRole="button"
                accessibilityState={{ selected: active }} accessibilityLabel={presetLabel}
                disabled={busy} onPress={() => { setMinutes(String(preset)); setTimed(false); }}
                style={{
                  flexGrow: 1, minHeight: 44, paddingHorizontal: 10, borderRadius: 12, borderWidth: 1.5,
                  alignItems: "center", justifyContent: "center",
                  borderColor: active ? theme.primary : theme.border,
                  backgroundColor: active ? theme.accent : theme.surface,
                }}>
                <Text style={{
                  fontSize: 13.5, fontWeight: "600", fontVariant: ["tabular-nums"],
                  color: active ? theme.accentText : theme.text,
                }}>{presetLabel}</Text>
              </ButtonSurface>;
            })}
          </View>
        </>}
      </View>
      {timed && <Text style={styles.muted}>{copy.checkTime}</Text>}
    </View>

    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <Text accessibilityRole="header" style={sectionLabel}>{copy.intensity}</Text>
          {optional && <View style={{
            paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999,
            backgroundColor: theme.background, borderWidth: 1, borderColor: theme.border,
          }}>
            <Text style={{ color: theme.muted, fontSize: 12, fontWeight: "600" }}>{copy.optional}</Text>
          </View>}
        </View>
        {optional && intensity && <ButtonSurface accessibilityRole="button" disabled={busy}
          onPress={() => setIntensity(null)}
          style={{ minHeight: 36, paddingHorizontal: 6, justifyContent: "center" }}>
          <Text style={{ color: theme.primaryStrong, fontSize: 13.5, fontWeight: "600" }}>{copy.clear}</Text>
        </ButtonSurface>}
      </View>
      <View accessibilityRole={optional ? undefined : "radiogroup"} accessibilityLabel={copy.intensity}
        style={{ gap: 8 }}>
        {intensities.map((level, index) => {
          const selected = intensity === level;
          const bars = index + 1;
          const barColor = level === "vigorous" ? theme.energy : theme.progress;
          const hint = activityLevelHint(t, level, kind);
          return <ButtonSurface key={level}
            accessibilityRole={optional ? "button" : "radio"}
            accessibilityState={optional ? { selected } : { checked: selected }}
            accessibilityLabel={`${copy.shortLevels[level]}, ${hint}`}
            disabled={busy}
            onPress={() => setIntensity(optional && selected ? null : level)}
            style={{
              flexDirection: "row", alignItems: "center", gap: 12, minHeight: 58,
              paddingHorizontal: 14, paddingVertical: 10, borderRadius: 16, borderWidth: 1.5,
              borderColor: selected ? theme.primary : theme.border,
              backgroundColor: selected ? theme.accent : theme.background,
            }}>
            <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 3, height: 22 }}>
              {[42, 72, 100].map((height, barIndex) => <View key={height}
                style={{
                  width: 6, height: `${height}%`, borderRadius: 3,
                  backgroundColor: barIndex < bars ? barColor : theme.track,
                }} />)}
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{
                fontSize: 15.5, fontWeight: "700",
                color: selected ? theme.accentText : theme.text,
              }}>{copy.shortLevels[level]}</Text>
              <Text style={{ fontSize: 13, lineHeight: 18, color: theme.muted }}>{hint}</Text>
            </View>
            <View style={{
              width: 22, height: 22, borderRadius: 11, borderWidth: 1.5,
              alignItems: "center", justifyContent: "center",
              borderColor: selected ? theme.primary : theme.border,
              backgroundColor: selected ? theme.primary : theme.surface,
            }}>
              {selected && <Icon name="check" size={13} color={theme.primaryText} />}
            </View>
          </ButtonSurface>;
        })}
      </View>
    </View>

    <View style={{
      flexDirection: "row", alignItems: "flex-start", gap: 10,
      padding: 12, borderRadius: 14, backgroundColor: theme.background,
      borderWidth: 1, borderColor: theme.border,
    }}>
      <View style={{ marginTop: 2 }}>
        <Icon name="flame" size={17} color={theme.primaryStrong} />
      </View>
      <Text style={{ flex: 1, fontSize: 13, lineHeight: 19, color: theme.muted }}>
        <Text style={{ fontWeight: "700", color: theme.text }}>{copy.aboutEstimate}: </Text>
        {copy.reference[kind]} {copy.cap}
      </Text>
    </View>
  </View>;

  const standardFooter = <>
    {!!error && <Notice text={error} alert />}
    <Button title={saveLabel} disabled={!body || busy || !!started} onPress={() => void update("save")} />
  </>;

  const activitySheet = !simple && open ? <JournalSheet title={copy.open} locked={busy} footer={standardFooter}
    close={() => { setOpen(false); setError(""); }}>
    {standardFields}
  </JournalSheet> : null;

  if (report) {
    const days = activityHistory(report, t, locale);
    const hiddenDays = Math.max(0, days.length - previewLimit);
    const visibleDays = showAllDays || hiddenDays === 0 ? days : days.slice(0, previewLimit);
    const historyRow = { flexDirection: "row", alignItems: "center", gap: 8 } as const;
    return <View style={styles.panel}>
      <View style={historyRow}>
        <Icon name="history" color={theme.primaryStrong} />
        <Text accessibilityRole="header" style={[styles.header, { flex: 1 }]}>{copy.history}</Text>
      </View>
      <Button title={copy.open} leadingIcon="plus" variant="secondary" disabled={busy}
        onPress={() => void update("open")} />
      {!days.length && !loadError && <Text style={styles.muted}>{copy.noRecent}</Text>}
      {!!error && !open && <Notice text={error} alert />}
      {!!loadError && <><Notice text={loadError} alert />
        <Button title={t.retry} onPress={() => setAttempt(n => n + 1)} variant="secondary" /></>}
      {visibleDays.map(({ day, date, workout, minutes, activities }) => {
        const dayExpanded = !!expandedHistoryDays[day];
        const hiddenEntries = Math.max(0, (activities?.length ?? 0) - previewLimit);
        const visibleActivities = dayExpanded || hiddenEntries === 0 ? activities : activities?.slice(0, previewLimit);
        return <View key={day} style={[styles.divider, { gap: 8 }]}>
          <Text accessibilityRole="header" style={styles.muted}>{date}</Text>
          {workout && <View style={historyRow}><Icon name="workout" color={theme.primary} />
            <Text style={[styles.body, { flex: 1 }]}>{workout[0]}</Text>
            <Text style={[styles.body, { color: theme.primaryStrong, fontWeight: "700" }]}>{workout[1]}</Text></View>}
          {!!minutes && <View style={historyRow}><Icon name="history" color={theme.water} />
            <Text style={[styles.body, { flex: 1 }]}>{t.workout.weekOther}</Text>
            <Text style={[styles.body, { color: theme.waterStrong, fontWeight: "700" }]}>{minutes}</Text></View>}
          {!!minutes && !activities && !loadError && <Text style={styles.muted}>{t.loading}</Text>}
          {visibleActivities?.map(({ entry, name, duration, detail }) => <View key={entry.id} style={[historyRow, { paddingLeft: 30 }]}>
            <View style={{ flex: 1 }}><Text style={styles.body}>{name} · {duration}</Text>
              {!!detail && <Text style={styles.muted}>{detail}</Text>}</View>
            <ButtonSurface style={styles.iconButton} disabled={busy} onPress={() => void remove(entry)}
              accessibilityLabel={t.journal.remove + " " + name + ", " + duration + ", " + date}>
              <Icon name="trash" color={theme.muted} size={19} />
            </ButtonSurface>
          </View>)}
          {hiddenEntries > 0 && <ButtonSurface accessibilityRole="button" accessibilityState={{ expanded: dayExpanded }}
            onPress={() => setExpandedHistoryDays(prev => ({ ...prev, [day]: !prev[day] }))}
            style={{
              flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
              minHeight: 40, borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 6,
            }}>
            <Text style={{ color: theme.primaryStrong, fontSize: 13.5, fontWeight: "700" }}>
              {dayExpanded ? t.journal.showLess : t.journal.moreActivities.replace("{count}", number.format(hiddenEntries))}
            </Text>
            <Icon name="chevronDown" size={15} color={theme.primaryStrong}
              style={{ transform: [{ rotate: dayExpanded ? "180deg" : "0deg" }] }} />
          </ButtonSurface>}
        </View>;
      })}
      {hiddenDays > 0 && <ButtonSurface accessibilityRole="button" accessibilityState={{ expanded: showAllDays }}
        onPress={() => setShowAllDays(value => !value)}
        style={{
          flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
          minHeight: 44, borderTopWidth: 1, borderTopColor: theme.border, marginTop: 4, paddingTop: 8,
        }}>
        <Text style={{ color: theme.primaryStrong, fontSize: 14, fontWeight: "700" }}>
          {showAllDays ? t.journal.showLess : t.journal.moreDays.replace("{count}", number.format(hiddenDays))}
        </Text>
        <Icon name="chevronDown" size={16} color={theme.primaryStrong}
          style={{ transform: [{ rotate: showAllDays ? "180deg" : "0deg" }] }} />
      </ButtonSurface>}
      {activitySheet}
      {dialog}
    </View>;
  }

  return <View style={daily ? [styles.panel, { gap: 14 }] : { gap: 12 }}>
    {daily && <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{
          width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center",
          backgroundColor: theme.waterSurface,
        }}>
          <Icon name="activityRunning" size={20} color={theme.waterStrong} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text accessibilityRole="header" style={[styles.header, { fontSize: 16.5 }]}>{copy.today}</Text>
          {summary && <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            {summary.goal_reached && <Icon name="check" size={14} color={theme.waterStrong} />}
            <Text style={{
              fontSize: 13, fontWeight: "600",
              color: summary.goal_reached ? theme.waterStrong : theme.muted,
            }}>
              {summary.goal_reached ? copy.active : copy.goal.replace("{count}", number.format(summary.goal_minutes))}
            </Text>
          </View>}
        </View>
      </View>
      {loadError ? <><Notice text={loadError} alert />
        <Button variant="secondary" title={t.retry} onPress={() => setAttempt(n => n + 1)} /></>
        : summary ? <View style={{ gap: 10 }} accessibilityLiveRegion="polite">
          <View style={[row, { alignItems: "center", gap: 14 }]}>
            <ProgressRing fraction={summary.progress}>
              {fontScale <= 1.2 ? <>
                <Text style={[styles.title, { fontSize: 26 }]}>{number.format(summary.minutes)}</Text>
                <Text style={styles.muted}>{copy.minuteUnit}</Text>
              </> : <Icon name="workout" color={theme.primaryStrong} />}
            </ProgressRing>
            <View style={{ flexGrow: 1, flexBasis: 148, gap: 8 }}>
              <View style={{
                gap: 6, paddingHorizontal: 11, paddingVertical: 8, borderRadius: 14,
                backgroundColor: theme.background, borderWidth: 1, borderColor: theme.border,
              }}>
                <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", flexWrap: "wrap", gap: 4 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                    <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: theme.water }} />
                    <Text style={{ color: theme.muted, fontSize: 12.5, fontWeight: "600" }}>{copy.today}</Text>
                  </View>
                  <Text style={{ color: theme.text, fontSize: 15, fontWeight: "700", fontVariant: ["tabular-nums"] }}>
                    {number.format(summary.minutes)}
                    <Text style={{ color: theme.muted, fontSize: 12.5, fontWeight: "600" }}> / {number.format(summary.goal_minutes)} {copy.minuteUnit}</Text>
                  </Text>
                </View>
                <View style={{ height: 6, borderRadius: 99, backgroundColor: theme.waterSurface, overflow: "hidden" }}>
                  <View style={{ height: "100%", borderRadius: 99, backgroundColor: theme.water, width: `${Math.min(100, summary.progress * 100)}%` }} />
                </View>
              </View>
              <View style={{
                flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", flexWrap: "wrap", gap: 4,
                paddingHorizontal: 11, paddingVertical: 8, borderRadius: 14,
                backgroundColor: theme.background, borderWidth: 1, borderColor: theme.border,
              }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Icon name="flame" size={14} color={theme.primaryStrong} />
                  <Text style={{ color: theme.primaryStrong, fontSize: 12.5, fontWeight: "600" }}>{copy.energy}</Text>
                </View>
                <Text style={{ color: theme.text, fontSize: 15, fontWeight: "700", fontVariant: ["tabular-nums"] }}>
                  {summary.estimated_kcal == null ? "—" : number.format(summary.estimated_kcal)}
                  <Text style={{ color: theme.muted, fontSize: 12.5, fontWeight: "600" }}> {t.plan.calorieUnit}</Text>
                </Text>
              </View>
            </View>
          </View>
          {summary.partial && <Text style={styles.muted}>{copy.partial}</Text>}
        </View> : <Text style={styles.muted}>{t.loading}</Text>}
    </>}
    {!simple && (daily ? <ButtonSurface accessibilityRole="button" disabled={busy} onPress={() => void update("open")}
      style={{
        flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
        minHeight: 46, paddingHorizontal: 16, borderRadius: 999, backgroundColor: theme.accent,
      }}>
      <Icon name="plus" size={17} color={theme.accentText} />
      <Text style={{ color: theme.accentText, fontSize: 15, fontWeight: "700" }}>{copy.open}</Text>
    </ButtonSurface> : <Button title={copy.open}
      leadingIcon="plus" variant="secondary" disabled={busy}
      onPress={() => void update("open")} />)}
    {!!error && !open && <Notice text={error} alert />}
    {back ? <>
      {simpleFields}
      {simpleFooter}
      <Button title={easy.back} large variant="secondary" disabled={busy} onPress={back} />
    </> : activitySheet}
    {logs && logs.length > 0 && (() => {
      const hiddenLogs = Math.max(0, logs.length - previewLimit);
      const visibleLogs = showAllLogs || hiddenLogs === 0 ? logs : logs.slice(0, previewLimit);
      return <View style={daily ? { gap: 4, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.border } : { gap: 4 }}>
        {!daily && <Text accessibilityRole="header" style={styles.header}>{copy.today}</Text>}
        {visibleLogs.map((entry, index) => {
          const entryName = entry.name ?? copy.kinds[entry.kind];
          const entryDuration = copy.minutes.replace("{count}", number.format(entry.minutes));
          return <View key={entry.id} style={[
            { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },
            index > 0 && { borderTopWidth: 1, borderTopColor: theme.border },
          ]}>
            <View style={{
              width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center",
              backgroundColor: theme.background, borderWidth: 1, borderColor: theme.border,
            }}>
              <Icon name={activityKindIcons[entry.kind]} size={19} color={theme.primaryStrong} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[styles.body, { fontWeight: "700" }]}>{entryName}</Text>
              <Text style={styles.muted}>
                {entryDuration}
                {entry.estimated_kcal != null && ` · ${copy.estimate.replace("{count}", number.format(entry.estimated_kcal))}`}
              </Text>
            </View>
            <ButtonSurface accessibilityRole="button"
              accessibilityLabel={`${t.journal.remove} ${entryName}, ${entryDuration}`}
              disabled={busy} onPress={() => void remove(entry)}
              style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" }}>
              <Icon name="trash" size={18} color={theme.danger} />
            </ButtonSurface>
          </View>;
        })}
        {hiddenLogs > 0 && <ButtonSurface accessibilityRole="button" accessibilityState={{ expanded: showAllLogs }}
          onPress={() => setShowAllLogs(value => !value)}
          style={{
            flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
            minHeight: 44, borderTopWidth: 1, borderTopColor: theme.border, marginTop: 4, paddingTop: 8,
          }}>
          <Text style={{ color: theme.primaryStrong, fontSize: 14, fontWeight: "700" }}>
            {showAllLogs ? t.journal.showLess : t.journal.moreActivities.replace("{count}", number.format(hiddenLogs))}
          </Text>
          <Icon name="chevronDown" size={16} color={theme.primaryStrong}
            style={{ transform: [{ rotate: showAllLogs ? "180deg" : "0deg" }] }} />
        </ButtonSurface>}
      </View>;
    })()}
    {dialog}
  </View>;
}
