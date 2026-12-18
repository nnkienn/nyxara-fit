import { useEffect, useState } from "react";
import { AppState, Linking, StyleSheet, Switch, View } from "react-native";
import {
  apiData, checkinQuickTimes, reminderActions, reminderForm,
  reminderFormChanged, reminderQuickTimes, reminderSummary, validReminder,
  type FitTheme, type ReminderAction, type ReminderForm, type ReminderView,
} from "@nyxara-fit/shared";
import { nativeApi, nativeApiForProfile, nativeError } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { useFitAppearance, useThemeStyle } from "@/components/ui/appearance";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button, ButtonSurface, dawnGradient, Icon, Notice, Screen, useFitStyles } from "@/components/ui/primitives";
import { fitDisplayFont, Text } from "@/components/ui/typography";
import { useNutritionQueue } from "@/modules/journal/hooks/use-nutrition-queue";
import { TimePicker } from "../components/time-picker";
import { canNotify } from "../services/device";
import { queueDisable, syncReminder } from "../services/sync";

// nnkienn: định dạng thời điểm nhắc theo đúng múi giờ của hồ sơ
function formatReminderMoment(iso: string, locale: string, timeZone: string) {
  return new Intl.DateTimeFormat(locale, {
    weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone,
  }).format(new Date(iso));
}

// nnkienn: kiểu hiển thị riêng cho màn Cài đặt Thông báo đồng bộ với web
const createReminderStyles = (theme: FitTheme) => StyleSheet.create({
  group: { gap: 10 },
  sectionLabel: {
    fontSize: 13, fontWeight: "700", letterSpacing: .6, textTransform: "uppercase",
    color: theme.muted, paddingHorizontal: 4,
  },
  hero: {
    padding: 18, gap: 14, borderRadius: 24,
    backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.surfaceBorder,
  },
  heroActive: { ...dawnGradient(theme), borderColor: theme.accentOutline },
  heroHead: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12 },
  heroTitleRow: { flexDirection: "row", alignItems: "center", gap: 12, flex: 1 },
  heroIcon: {
    width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center",
    backgroundColor: theme.background, borderWidth: 1, borderColor: theme.border,
  },
  heroIconActive: { backgroundColor: theme.surface, borderColor: theme.accentOutline },
  heroIconWater: { backgroundColor: theme.waterSurface, borderColor: theme.waterSoft },
  heroIconDanger: { backgroundColor: theme.dangerSurface, borderColor: "transparent" },
  heroCopy: { flex: 1, gap: 2 },
  heroHeading: { fontFamily: fitDisplayFont, fontSize: 19, fontWeight: "700", color: theme.text },
  badge: {
    flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 5,
    borderRadius: 999, backgroundColor: theme.background, borderWidth: 1, borderColor: theme.border,
  },
  badgeActive: { backgroundColor: theme.surface, borderColor: theme.accentOutline },
  badgeWater: { backgroundColor: theme.waterSurface, borderColor: theme.waterSoft },
  badgeDanger: { backgroundColor: theme.dangerSurface, borderColor: "transparent" },
  badgeDot: { width: 7, height: 7, borderRadius: 4 },
  badgeText: { fontSize: 12, fontWeight: "700", color: theme.muted },
  focal: {
    padding: 14, gap: 12, borderRadius: 18,
    backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border,
  },
  clockValue: {
    fontFamily: fitDisplayFont, fontSize: 32, lineHeight: 36, fontWeight: "700",
    letterSpacing: -.8, color: theme.text, fontVariant: ["tabular-nums"],
  },
  facts: { flexDirection: "row", flexWrap: "wrap", gap: 14, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.border },
  fact: { minWidth: 120, flexGrow: 1, gap: 2 },
  factLabel: { fontSize: 12, fontWeight: "600", color: theme.muted },
  factValue: { fontSize: 14, fontWeight: "700", color: theme.text, fontVariant: ["tabular-nums"] },
  fieldHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 8 },
  fieldLabel: { fontSize: 15, fontWeight: "700", color: theme.text },
  tzLabel: { fontSize: 13, fontWeight: "600", color: theme.muted },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  presetChip: {
    minWidth: 68, minHeight: 44, paddingHorizontal: 12, alignItems: "center", justifyContent: "center",
    borderRadius: 12, borderWidth: 1.5, borderColor: theme.inputBorder, backgroundColor: theme.background,
  },
  presetChipSelected: { borderColor: theme.primary, backgroundColor: theme.accent },
  presetText: { fontFamily: fitDisplayFont, fontSize: 14, fontWeight: "600", color: theme.text, fontVariant: ["tabular-nums"] },
  presetTextSelected: { color: theme.accentText, fontWeight: "700" },
  dayGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  dayChip: {
    minWidth: 46, minHeight: 50, flexGrow: 1, alignItems: "center", justifyContent: "center", gap: 4,
    paddingHorizontal: 6, borderRadius: 14, borderWidth: 1.5, borderColor: theme.inputBorder, backgroundColor: theme.background,
  },
  dayChipSelected: { borderColor: theme.primary, backgroundColor: theme.accent },
  dayText: { fontFamily: fitDisplayFont, fontSize: 14, fontWeight: "700", color: theme.muted },
  dayTextSelected: { color: theme.accentText },
  dayDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "transparent" },
  dayDotSelected: { backgroundColor: theme.primary },
  switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 48 },
  switchCopy: { flex: 1, gap: 2 },
  quietGrid: { flexDirection: "row", gap: 12 },
  quietCol: { flex: 1, gap: 6 },
  pauseRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  pauseBtn: { flex: 1, minWidth: 140 },
  saveNote: { fontSize: 14, fontWeight: "600", color: theme.muted },
  saveNoteDirty: { color: theme.accentText, fontWeight: "700" },
  previewCard: {
    padding: 12, gap: 4, borderRadius: 16,
    backgroundColor: theme.accent, borderWidth: 1, borderColor: theme.accentOutline,
  },
  previewLabel: {
    fontSize: 11, fontWeight: "700", letterSpacing: .5, textTransform: "uppercase", color: theme.accentText,
  },
  previewBody: { fontSize: 14, lineHeight: 20, color: theme.text },
});

// nnkienn: tùy chọn nhắc theo lịch tập, dùng chung trạng thái và lời kể với web
export default function ReminderSettings() {
  const { t, locale } = useLanguage();
  const copy = t.settings.reminders;
  const { online } = useNutritionQueue();
  const [confirm, dialog] = useConfirmDialog();
  const styles = useFitStyles();
  const rStyles = useThemeStyle(createReminderStyles);
  const { theme } = useFitAppearance();
  const [view, setView] = useState<ReminderView>();
  const [form, setForm] = useState<ReminderForm>();
  const [profile, setProfile] = useState<string>();
  const [simple, setSimple] = useState(false);
  const [selected, setSelected] = useState<ReminderAction>();
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [attempt, setAttempt] = useState(0);
  const body = simple ? styles.simpleBody : styles.body;

  useEffect(() => {
    let active = true;
    let loadedRevision: number | undefined;
    // nnkienn: đọc quyền thực tế sau khi người dùng trở lại từ Cài đặt hệ thống
    async function load() {
      try {
        const me = apiData(await nativeApi.GET("/profiles/me"));
        const state = apiData(await nativeApiForProfile(me.id).GET("/me/notification-preferences"));
        const allowed = await canNotify();
        if (!active) return;
        setProfile(me.id);
        setSimple(me.ui_mode === "simple");
        setView(state);
        setNotice("");
        if (loadedRevision !== state.revision) {
          loadedRevision = state.revision;
          setForm(reminderForm(state, locale));
          setSelected(undefined);
        }
        setBlocked(state.this_device && !allowed);
        setError("");
      } catch (failure) {
        if (active) setError(nativeError(failure, t));
      }
    }
    if (online) void load();
    const sub = AppState.addEventListener("change", state => {
      if (online && state === "active") void load();
    });
    return () => { active = false; sub.remove(); };
  }, [attempt, locale, t, online]);

  // nnkienn: bật tại máy chỉ sau khi cấp quyền, tắt offline hủy lịch ngay
  async function change(action: ReminderAction) {
    if (!view || !form || !profile || busy) return;
    const editing = action === "enable" || action === "save";
    if (editing && !validReminder(form)) {
      setError(copy.invalid);
      return;
    }
    const transfer = view.enabled && !view.this_device;
    if (simple || action === "disable_all" || (action === "enable" && transfer)) {
      if (await confirm({ title: copy.confirm, detail: transfer ? copy.change : copy.hint,
        actionLabel: copy[action], cancelLabel: t.journal.cancel, large: simple }) !== "confirmed") return;
    }
    setBusy(true);
    setNotice("");
    setError("");
    try {
      if (action === "enable" && !await canNotify(copy.workout)) {
        setBlocked(true);
        return;
      }
      const disabling = action === "disable_all" || action === "disable_device";
      if (disabling) {
        await queueDisable(profile, view, action);
        setNotice(copy.offline);
        setView(undefined);
        if (!online) return;
      } else {
        apiData(await nativeApiForProfile(profile).PATCH("/me/notification-preferences", {
          body: { action: action === "enable" ? "enable_local" : action, revision: view.revision,
            form: editing ? form : undefined },
        }));
      }
      const state = await syncReminder();
      if (!state) throw new Error();
      setView(state);
      setForm(reminderForm(state, locale));
      setSelected(undefined);
      setBlocked(state.this_device && !await canNotify());
      setNotice(disabling && state.enabled ? "" : copy.saved);
      if (disabling && state.enabled) setError(copy.changed);
    } catch (failure) {
      setError(nativeError(failure, t));
    } finally {
      setBusy(false);
    }
  }

  function toggleWeekday(day: number) {
    if (!form) return;
    const checked = form.weekdays.includes(day);
    const next = checked
      ? form.weekdays.filter(value => value !== day)
      : [...new Set([...form.weekdays, day])].sort((a, b) => a - b);
    setForm({ ...form, weekdays: next });
  }

  const defaults = view?.defaults;
  const defaultQuietStart = defaults?.quiet_start ?? "22:00";
  const defaultQuietEnd = defaults?.quiet_end ?? "07:00";
  const defaultCheckinTime = defaults?.daily_checkin_time ?? "20:30";
  const defaultPreferredTime = defaults?.preferred_time ?? "18:00";

  // nnkienn: dùng hộp thoại chọn giờ 24h thay vì gõ tay trên Expo
  function clock(key: "preferred_time" | "daily_checkin_time" | "quiet_start" | "quiet_end", label: string, compact = false) {
    if (!form) return null;
    const fallback = key === "quiet_start" ? defaultQuietStart
      : key === "quiet_end" ? defaultQuietEnd
      : key === "daily_checkin_time" ? defaultCheckinTime : defaultPreferredTime;
    return <View style={{ gap: 6 }}>
      <Text style={compact ? rStyles.fieldLabel : body}>{label}</Text>
      <TimePicker label={label} value={form[key] ?? ""} fallback={fallback}
        disabled={busy} compact={compact} large={simple}
        onChange={value => setForm({ ...form, [key]: value })} />
    </View>;
  }

  const actions = view ? reminderActions(view) : [];

  if (simple) {
    return <Screen>
      {dialog}
      <Text accessibilityRole="header" style={styles.title}>{copy.workout}</Text>
      {error ? <><Notice alert large text={error} />
        <Button large title={t.retry} onPress={() => setAttempt(n => n + 1)} /></> : null}
      {notice ? <Notice large text={notice} /> : null}
      {blocked && <>
        <Notice alert large text={copy.blocked} />
        <Button large title={copy.settings} onPress={() => void Linking.openSettings()} />
      </>}
      {form && view ? <>
        <View style={styles.panel}>
          <Text style={body}>{copy.hint}</Text>
          <Text style={body}>{copy.local}</Text>
          <Notice large text={reminderSummary(view, locale, copy)} />
          {clock("preferred_time", copy.time + " · " + view.timezone)}
          <Text style={body}>{copy.days}</Text>
          <View style={styles.row}>
            {copy.weekdays.map((name, day) => {
              const checked = form.weekdays.includes(day);
              return <ButtonSurface key={name} accessibilityLabel={name} accessibilityRole="checkbox"
                accessibilityState={{ checked }} disabled={busy}
                style={[styles.button, styles.secondary, styles.large, checked && styles.controlSelected]}
                onPress={() => toggleWeekday(day)}>
                <Text style={body}>{checked ? "✓ " : ""}{name}</Text>
              </ButtonSurface>;
            })}
          </View>
          <View style={styles.row}>
            <Text style={body}>{copy.stories}</Text>
            <Switch accessibilityLabel={copy.stories} value={form.stories} disabled={busy}
              onValueChange={stories => setForm({ ...form, stories })} />
          </View>
          <Text style={body}>{copy.storyHint}</Text>
          <View style={styles.row}>
            <Text style={body}>{copy.checkinToggle}</Text>
            <Switch accessibilityLabel={copy.checkinToggle} value={form.daily_checkin ?? true} disabled={busy}
              onValueChange={daily_checkin => setForm({ ...form, daily_checkin })} />
          </View>
          <Text style={body}>{copy.checkinHint}</Text>
          {(form.daily_checkin ?? true) && clock("daily_checkin_time", copy.checkinTime)}
          <View style={styles.row}>
            <Text style={body}>{copy.quiet}</Text>
            <Switch accessibilityLabel={copy.quiet} value={form.quiet_start !== null} disabled={busy}
              onValueChange={quiet => setForm({ ...form, quiet_start: quiet ? defaultQuietStart : null, quiet_end: quiet ? defaultQuietEnd : null })} />
          </View>
          {form.quiet_start !== null && <>{clock("quiet_start", copy.from)}{clock("quiet_end", copy.to)}</>}
        </View>
        {actions.map(action => {
          const title = action === "enable" && view.enabled ? copy.transfer : copy[action];
          return <ButtonSurface key={action} accessibilityRole="radio" accessibilityLabel={title}
            accessibilityState={{ checked: selected === action }} disabled={busy} onPress={() => setSelected(action)}
            style={[styles.button, styles.secondary, styles.large, selected === action && styles.controlSelected]}>
            <Text style={body}>{title}</Text>
          </ButtonSurface>;
        })}
        <Button title={t.coach.continue} disabled={!selected} busy={busy} large
          onPress={() => selected && void change(selected)} />
      </> : !error && !notice && <Notice text={online ? t.loading : t.offline} large />}
    </Screen>;
  }

  const heroState = !view ? "off" : blocked ? "attention" : (view.status_state ?? "off");
  const badgeLabel = heroState === "active" ? copy.stateActive
    : heroState === "attention" ? copy.stateReconnect
    : heroState === "paused" ? copy.statePaused
    : heroState === "other" ? copy.stateOtherDevice : copy.stateOff;
  const statusLine = view
    ? (view.paused_until
      ? `${copy.status.paused} ${formatReminderMoment(view.paused_until, locale, view.timezone)}`
      : copy.status[view.reason])
    : "";
  const dirty = Boolean(view && form && reminderFormChanged(view, form));
  const quietConflict = Boolean(view?.workout_in_quiet);
  const checkinQuietConflict = Boolean(view?.checkin_in_quiet);
  const primaryAction: ReminderAction | undefined = actions.includes("enable") ? "enable"
    : actions.includes("save") ? "save" : undefined;
  const primaryTitle = !primaryAction || !view ? ""
    : primaryAction === "save" ? copy.save
    : view.enabled ? copy.transfer : copy.enable;
  const selectedDaysLabel = form && form.weekdays.length > 0
    ? [...new Set(form.weekdays)].sort((a, b) => a - b).map(day => copy.weekdaysShort[day]).join(" · ")
    : copy.days;
  const hasControls = actions.some(action => action === "tomorrow" || action === "week" || action === "disable_device" || action === "disable_all");

  return <Screen>
    {dialog}
    <View style={{ gap: 4 }}>
      <Text accessibilityRole="header" style={styles.title}>{copy.title}</Text>
      <Text style={styles.muted}>{copy.hint}</Text>
    </View>
    {error ? <><Notice alert text={error} />
      {!view && <Button title={t.retry} variant="secondary" onPress={() => setAttempt(n => n + 1)} />}</> : null}
    {notice ? <Notice text={notice} /> : null}
    {blocked && <>
      <Notice alert text={copy.blocked} />
      <Button title={copy.settings} variant="secondary" onPress={() => void Linking.openSettings()} />
    </>}

    {form && view ? <>
      <View style={[rStyles.hero, heroState === "active" && rStyles.heroActive]}>
        <View style={rStyles.heroHead}>
          <View style={rStyles.heroTitleRow}>
            <View style={[
              rStyles.heroIcon,
              heroState === "active" && rStyles.heroIconActive,
              (heroState === "paused" || heroState === "other") && rStyles.heroIconWater,
              heroState === "attention" && rStyles.heroIconDanger,
            ]}>
              <Icon name="bell" size={22} color={
                heroState === "active" ? theme.primary
                  : heroState === "attention" ? theme.danger
                  : heroState === "paused" || heroState === "other" ? theme.waterStrong
                  : theme.primaryStrong
              } />
            </View>
            <View style={rStyles.heroCopy}>
              <Text style={rStyles.heroHeading}>{copy.workout}</Text>
              <Text style={styles.muted}>{statusLine}</Text>
            </View>
          </View>
          <View style={[
            rStyles.badge,
            heroState === "active" && rStyles.badgeActive,
            (heroState === "paused" || heroState === "other") && rStyles.badgeWater,
            heroState === "attention" && rStyles.badgeDanger,
          ]}>
            {heroState !== "off" && <View style={[rStyles.badgeDot, {
              backgroundColor: heroState === "active" ? theme.accentText
                : heroState === "attention" ? theme.danger : theme.waterStrong,
            }]} />}
            <Text style={[rStyles.badgeText, heroState === "active" && { color: theme.accentText },
              (heroState === "paused" || heroState === "other") && { color: theme.waterStrong },
              heroState === "attention" && { color: theme.danger }]}>{badgeLabel}</Text>
          </View>
        </View>

        <View style={rStyles.focal}>
          <View style={{ gap: 2 }}>
            <Text style={rStyles.clockValue}>{form.preferred_time || "--:--"}</Text>
            <Text style={styles.muted}>{selectedDaysLabel}</Text>
          </View>
          <View style={rStyles.facts}>
            {view.enabled && <View style={rStyles.fact}>
              <Text style={rStyles.factLabel}>{copy.selected}</Text>
              <Text style={rStyles.factValue}>{view.this_device ? copy.here : view.selected_device}</Text>
            </View>}
            {view.next_reminder && <View style={rStyles.fact}>
              <Text style={rStyles.factLabel}>{copy.next}</Text>
              <Text style={rStyles.factValue}>{formatReminderMoment(view.next_reminder.at, locale, view.timezone)}</Text>
            </View>}
            {view.next_checkin && <View style={rStyles.fact}>
              <Text style={rStyles.factLabel}>{copy.checkinNext}</Text>
              <Text style={rStyles.factValue}>{formatReminderMoment(view.next_checkin.at, locale, view.timezone)}</Text>
            </View>}
            {view.remaining > 0 && <View style={rStyles.fact}>
              <Text style={rStyles.factLabel}>{copy.remaining}</Text>
              <Text style={rStyles.factValue}>{view.remaining}</Text>
            </View>}
          </View>
        </View>

        <Text style={styles.muted}>{copy.local}</Text>
        {actions.includes("resume") && <Button title={copy.resume} leadingIcon="play" disabled={busy}
          onPress={() => void change("resume")} />}
      </View>

      <View style={rStyles.group}>
        <Text accessibilityRole="header" style={rStyles.sectionLabel}>{copy.scheduleSection}</Text>
        <View style={styles.panel}>
          <View style={rStyles.fieldHead}>
            <Text style={rStyles.fieldLabel}>{copy.time}</Text>
            <Text style={rStyles.tzLabel}>{view.timezone}</Text>
          </View>
          <TimePicker label={copy.time} value={form.preferred_time} disabled={busy}
            onChange={preferred_time => setForm({ ...form, preferred_time })} />
          <View style={rStyles.chipRow}>
            {reminderQuickTimes.map(preset => {
              const active = form.preferred_time === preset;
              return <ButtonSurface key={preset} accessibilityLabel={preset} accessibilityState={{ selected: active }}
                disabled={busy} style={[rStyles.presetChip, active && rStyles.presetChipSelected]}
                onPress={() => setForm({ ...form, preferred_time: preset })}>
                <Text style={[rStyles.presetText, active && rStyles.presetTextSelected]}>{preset}</Text>
              </ButtonSurface>;
            })}
          </View>
          <Text style={rStyles.fieldLabel}>{copy.days}</Text>
          <View style={rStyles.dayGrid}>
            {copy.weekdays.map((name, day) => {
              const checked = form.weekdays.includes(day);
              return <ButtonSurface key={name} accessibilityLabel={name} accessibilityRole="checkbox"
                accessibilityState={{ checked }} disabled={busy}
                style={[rStyles.dayChip, checked && rStyles.dayChipSelected]}
                onPress={() => toggleWeekday(day)}>
                <Text style={[rStyles.dayText, checked && rStyles.dayTextSelected]}>{copy.weekdaysShort[day]}</Text>
                <View style={[rStyles.dayDot, checked && rStyles.dayDotSelected]} />
              </ButtonSurface>;
            })}
          </View>
        </View>
      </View>

      <View style={rStyles.group}>
        <Text accessibilityRole="header" style={rStyles.sectionLabel}>{copy.checkinSection}</Text>
        <View style={styles.panel}>
          <View style={rStyles.switchRow}>
            <View style={rStyles.switchCopy}>
              <Text style={rStyles.fieldLabel}>{copy.checkinToggle}</Text>
              <Text style={styles.muted}>{copy.checkinHint}</Text>
            </View>
            <Switch accessibilityLabel={copy.checkinToggle} value={form.daily_checkin ?? true} disabled={busy}
              onValueChange={daily_checkin => setForm({ ...form, daily_checkin })} />
          </View>
          {(form.daily_checkin ?? true) && <View style={{ gap: 10 }}>
            <View style={rStyles.fieldHead}>
              <Text style={rStyles.fieldLabel}>{copy.checkinTime}</Text>
              <Text style={rStyles.tzLabel}>{view.timezone}</Text>
            </View>
            <TimePicker label={copy.checkinTime} value={form.daily_checkin_time ?? defaultCheckinTime} fallback={defaultCheckinTime}
              disabled={busy} onChange={daily_checkin_time => setForm({ ...form, daily_checkin_time })} />
            <View style={rStyles.chipRow}>
              {checkinQuickTimes.map(preset => {
                const active = (form.daily_checkin_time ?? defaultCheckinTime) === preset;
                return <ButtonSurface key={preset} accessibilityLabel={preset} accessibilityState={{ selected: active }}
                  disabled={busy} style={[rStyles.presetChip, active && rStyles.presetChipSelected]}
                  onPress={() => setForm({ ...form, daily_checkin_time: preset })}>
                  <Text style={[rStyles.presetText, active && rStyles.presetTextSelected]}>{preset}</Text>
                </ButtonSurface>;
              })}
            </View>
            <View style={rStyles.previewCard}>
              <Text style={rStyles.previewLabel}>{copy.checkinPreviewLabel}</Text>
              <Text style={rStyles.previewBody}>“{copy.checkinPreviewBody}”</Text>
            </View>
            {checkinQuietConflict && <Notice alert text={copy.checkinQuietOverlap} />}
          </View>}
        </View>
      </View>

      <View style={rStyles.group}>
        <Text accessibilityRole="header" style={rStyles.sectionLabel}>{copy.optionsSection}</Text>
        <View style={styles.panel}>
          <View style={[rStyles.switchRow, styles.divider]}>
            <View style={rStyles.switchCopy}>
              <Text style={rStyles.fieldLabel}>{copy.stories}</Text>
              <Text style={styles.muted}>{copy.storyHint}</Text>
            </View>
            <Switch accessibilityLabel={copy.stories} value={form.stories} disabled={busy}
              onValueChange={stories => setForm({ ...form, stories })} />
          </View>
          <View style={rStyles.switchRow}>
            <View style={rStyles.switchCopy}>
              <Text style={rStyles.fieldLabel}>{copy.quiet}</Text>
              <Text style={styles.muted}>{copy.quietHint}</Text>
            </View>
            <Switch accessibilityLabel={copy.quiet} value={form.quiet_start !== null} disabled={busy}
              onValueChange={quiet => setForm({ ...form, quiet_start: quiet ? defaultQuietStart : null, quiet_end: quiet ? defaultQuietEnd : null })} />
          </View>
          {form.quiet_start !== null && <View style={{ gap: 10 }}>
            <View style={rStyles.quietGrid}>
              <View style={rStyles.quietCol}>{clock("quiet_start", copy.from, true)}</View>
              <View style={rStyles.quietCol}>{clock("quiet_end", copy.to, true)}</View>
            </View>
            {quietConflict && <Notice alert text={copy.quietOverlap} />}
          </View>}
        </View>
      </View>

      {primaryAction && <View style={styles.panel}>
        <Text style={[rStyles.saveNote, dirty && rStyles.saveNoteDirty]}>
          {dirty ? copy.unsaved : copy.hint}
        </Text>
        <Button title={primaryTitle} disabled={busy} busy={busy} onPress={() => void change(primaryAction)} />
      </View>}

      {hasControls && <View style={rStyles.group}>
        <Text accessibilityRole="header" style={rStyles.sectionLabel}>{copy.controlsSection}</Text>
        {(actions.includes("tomorrow") || actions.includes("week")) && <View style={rStyles.pauseRow}>
          {actions.includes("tomorrow") && <Button style={rStyles.pauseBtn} title={copy.tomorrow} leadingIcon="pause"
            variant="secondary" disabled={busy} onPress={() => void change("tomorrow")} />}
          {actions.includes("week") && <Button style={rStyles.pauseBtn} title={copy.week} leadingIcon="calendar"
            variant="secondary" disabled={busy} onPress={() => void change("week")} />}
        </View>}
        {(actions.includes("disable_device") || actions.includes("disable_all")) && <View style={styles.panel}>
          {actions.includes("disable_device") && <Button title={copy.disable_device} variant="destructive"
            disabled={busy} onPress={() => void change("disable_device")} />}
          {actions.includes("disable_all") && <Button title={copy.disable_all} variant="destructive"
            disabled={busy} onPress={() => void change("disable_all")} />}
        </View>}
      </View>}
    </> : !error && !notice && <Notice text={online ? t.loading : t.offline} />}
  </Screen>;
}
