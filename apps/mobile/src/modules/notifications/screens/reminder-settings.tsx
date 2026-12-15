import { useEffect, useState } from "react";
import { AppState, Linking, Switch, View } from "react-native";
import { apiData, reminderActions, reminderForm, reminderSummary, validReminder,
  type ReminderAction, type ReminderForm, type ReminderView } from "@nyxara-fit/shared";
import { nativeApi, nativeApiForProfile, nativeError } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button, ButtonSurface, Notice, Screen, useFitStyles } from "@/components/ui/primitives";
import { Text, TextInput } from "@/components/ui/typography";
import { useNutritionQueue } from "@/modules/journal/hooks/use-nutrition-queue";
import { canNotify } from "../services/device";
import { queueDisable, syncReminder } from "../services/sync";

// nnkienn: tùy chọn nhắc theo lịch tập, dùng chung trạng thái và lời kể với web
export default function ReminderSettings() {
  const { t, locale } = useLanguage();
  const copy = t.settings.reminders;
  const { online } = useNutritionQueue();
  const [confirm, dialog] = useConfirmDialog();
  const styles = useFitStyles();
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

  // nnkienn: dùng cùng định dạng giờ của hồ sơ trên Expo
  function clock(key: "preferred_time" | "quiet_start" | "quiet_end", label: string) {
    if (!form) return null;
    return <View style={{ gap: 6 }}>
      <Text style={body}>{label}</Text>
      <TextInput accessibilityLabel={label} style={[styles.input, simple && styles.simpleInput]}
        placeholder="18:30" editable={!busy} maxLength={5} value={form[key] ?? ""}
        onChangeText={value => setForm({ ...form, [key]: value })} />
    </View>;
  }

  const actions = view ? reminderActions(view) : [];
  return <Screen>
    {dialog}
    <Text accessibilityRole="header" style={styles.title}>{copy.workout}</Text>
    {error ? <><Notice alert large={simple} text={error} />
      <Button large={simple} title={t.retry} onPress={() => setAttempt(n => n + 1)} /></> : null}
    {notice ? <Notice large={simple} text={notice} /> : null}
    {blocked && <>
      <Notice alert large={simple} text={copy.blocked} />
      <Button large={simple} title={copy.settings} onPress={() => void Linking.openSettings()} />
    </>}
    {form && view ? <>
      <View style={styles.panel}>
        <Text style={body}>{copy.hint}</Text>
        <Text style={body}>{copy.local}</Text>
        <Notice large={simple} text={reminderSummary(view, locale, copy)} />
        {clock("preferred_time", copy.time + " · " + view.timezone)}
        <Text style={body}>{copy.days}</Text>
        <View style={styles.row}>
          {copy.weekdays.map((name, day) => {
            const checked = form.weekdays.includes(day);
            return <ButtonSurface key={name} accessibilityLabel={name} accessibilityRole="checkbox"
              accessibilityState={{ checked }} disabled={busy}
              style={[styles.button, styles.secondary, simple && styles.large, checked && styles.controlSelected]}
              onPress={() => setForm({ ...form, weekdays: checked ? form.weekdays.filter(value => value !== day) :
                [...form.weekdays, day] })}>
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
          <Text style={body}>{copy.quiet}</Text>
          <Switch accessibilityLabel={copy.quiet} value={form.quiet_start !== null} disabled={busy}
            onValueChange={quiet => setForm({ ...form, quiet_start: quiet ? "22:00" : null, quiet_end: quiet ? "07:00" : null })} />
        </View>
        {form.quiet_start !== null && <>{clock("quiet_start", copy.from)}{clock("quiet_end", copy.to)}</>}
      </View>
      {actions.map((action, index) => {
        const title = action === "enable" && view.enabled ? copy.transfer : copy[action];
        return simple ? <ButtonSurface key={action} accessibilityRole="radio" accessibilityLabel={title}
          accessibilityState={{ checked: selected === action }} disabled={busy} onPress={() => setSelected(action)}
          style={[styles.button, styles.secondary, styles.large, selected === action && styles.controlSelected]}>
          <Text style={body}>{title}</Text>
        </ButtonSurface> : <Button key={action} title={title} disabled={busy}
          variant={index ? "secondary" : "primary"} onPress={() => void change(action)} />;
      })}
      {simple && <Button title={t.coach.continue} disabled={!selected} busy={busy} large
        onPress={() => selected && void change(selected)} />}
    </> : !error && !notice && <Notice text={online ? t.loading : t.offline} />}
  </Screen>;
}
