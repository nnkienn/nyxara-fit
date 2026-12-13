import { router } from "expo-router";
import { useRef, useState } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { apiData, FitApiError, formatPlanDate, previewPlanChange, savePlanChange, shiftCalendarDay,
  type components, type PlanChange } from "@nyxara-fit/shared";
import { nativeApi, nativeError } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { useFitAppearance } from "@/components/ui/appearance";
import { Button, ButtonSurface, Icon, Notice, useFitStyles } from "@/components/ui/primitives";
import { Text, TextInput } from "@/components/ui/typography";

type Plan = components["schemas"]["Plan"];
type Session = components["schemas"]["PlanSession"];
type Item = components["schemas"]["PlanItem"];
type LoadFields = Record<"sets" | "rep_min" | "rep_max" | "weight_kg" | "weight_step_kg", string>;
type Panel = { planId: string; sessionId: string; revision: number } & (
  | { kind: "choices"; change: PlanChange }
  | { kind: "load"; position: number; fields: LoadFields }
  | { kind: "remove"; position: number }
);
type WeekPlanProps = {
  readonly plan: Plan;
  readonly profileId: string;
  readonly today: string;
  readonly initialDay: string;
  readonly onChange: (plan: Plan | null, error?: string) => void;
};

// nnkienn: dải ngày xuống hàng theo bề rộng chữ và màn hình
const ui = StyleSheet.create({
  days: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  day: { flexGrow: 1, maxWidth: "100%", minHeight: 44, padding: 5, alignItems: "center", gap: 3, borderRadius: 12 },
  dayLabel: { textAlign: "center", fontSize: 12 },
  session: { gap: 10 },
  card: { gap: 8, padding: 10, borderRadius: 12 },
  itemHeader: { flexDirection: "row", gap: 8 },
  itemDetails: { flex: 1 },
  number: { minWidth: 28, height: 28, paddingHorizontal: 4, borderRadius: 14, textAlign: "center", fontVariant: ["tabular-nums"] },
  link: { minHeight: 44, justifyContent: "center" },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  iconButton: { width: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  editor: { gap: 8, padding: 10, borderRadius: 12 },
  chip: { minHeight: 44, maxWidth: "100%", borderRadius: 999, paddingHorizontal: 12 },
  field: { flexBasis: 114, flexGrow: 1, gap: 4 },
});

// nnkienn: chuyển ký tự thập phân; giữ ô sai ở dạng số mà backend sẽ từ chối
function inputNumber(value: string) {
  const number = Number(value.trim().replace(",", "."));
  return Number.isFinite(number) ? number : 0;
}

// nnkienn: chỉnh buổi trong lộ trình tuần theo quyền và phiên bản backend trả về
export function WeekPlan({ plan, profileId, today, initialDay, onChange }: WeekPlanProps) {
  const { theme } = useFitAppearance();
  const styles = useFitStyles();
  const { t, locale } = useLanguage();
  const copy = t.planEdit;
  const { fontScale } = useWindowDimensions();
  const [picked, setPicked] = useState<string>();
  const [panel, setPanel] = useState<Panel>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const writing = useRef(false);
  const number = new Intl.NumberFormat(locale);
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
  const days = Array.from({ length: 7 }, (_, offset) => shiftCalendarDay(plan.week_start, offset));
  const selected = picked && days.includes(picked) ? picked : days.includes(initialDay) ? initialDay : plan.week_start;
  const selectedSession = plan.sessions.find(session => session.day === selected);
  const revision = plan.revision ?? 0;
  const activePanel = panel?.planId === plan.id && panel.revision === revision &&
    plan.sessions.some(session => session.id === panel.sessionId &&
      (panel.kind === "choices" && panel.change.position === undefined ? session.can_reschedule : session.editable)) ? panel : undefined;
  const fields = [
    ["sets", copy.sets], ["rep_min", copy.repMin], ["rep_max", copy.repMax],
    ["weight_kg", copy.weight], ["weight_step_kg", copy.weightStep],
  ] as const;
  const locked = { disabled: busy, scaleOnPress: false } as const;
  const editorStyle = [ui.editor, { backgroundColor: theme.soft }];
  const alert = error ? <Notice text={error} alert /> : null;

  // nnkienn: chỉ chạy một yêu cầu chỉnh tuần và tải lại khi buổi hoặc phiên bản đã đổi
  async function run(action: () => Promise<void>) {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (failure) {
      if (failure instanceof FitApiError && (failure.status === 404 || failure.status === 409)) {
        setPanel(undefined);
        try {
          const next = apiData(await nativeApi.GET("/plans/{profile_id}", {
            params: { path: { profile_id: profileId } },
          }));
          const message = nativeError(failure, { error: copy.changed, sessionExpired: t.sessionExpired });
          const replaced = next?.id !== plan.id;
          onChange(next, replaced ? message : undefined);
          if (!replaced) setError(message);
        } catch (refreshError) {
          setError(nativeError(refreshError, { error: t.setup.loadError, sessionExpired: t.sessionExpired }));
        }
      } else {
        setError(nativeError(failure, t));
      }
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  // nnkienn: mở đúng thẻ với danh sách ngày hoặc bài đã lọc từ backend
  function handlePreview(session: Session, position?: PlanChange["position"]) {
    void run(async () => {
      setPanel(undefined);
      const change = await previewPlanChange(nativeApi, profileId, plan, session, locale, position);
      setPanel({ kind: "choices", sessionId: session.id, planId: plan.id, revision: change.revision, change });
    });
  }

  // nnkienn: mở mức tập hoặc xác nhận bỏ bài trên phiên bản đang xem
  function handleOpenItem(sessionId: string, item: Item, kind: "load" | "remove") {
    if (writing.current) return;
    setError("");
    setNotice("");
    const target = { sessionId, planId: plan.id, revision, position: item.position };
    if (kind === "remove") {
      setPanel({ ...target, kind });
      return;
    }
    const rx = item.prescription;
    setPanel({ ...target, kind, fields: {
      sets: String(rx?.sets ?? 3), rep_min: String(rx?.rep_min ?? 8), rep_max: String(rx?.rep_max ?? 12),
      weight_kg: String(rx?.weight_kg ?? ""), weight_step_kg: rx?.weight_kg != null ? String(rx.weight_step_kg) : "",
    } });
  }

  // nnkienn: đóng bảng sửa và bỏ thông báo lỗi của thao tác đã huỷ
  function handleCancel() {
    if (writing.current) return;
    setPanel(undefined);
    setError("");
  }

  // nnkienn: đồng bộ toàn bộ lộ trình bằng phản hồi chính thức của lần ghi
  function save(message: string, request: () => Promise<Plan>) {
    void run(async () => {
      onChange(await request());
      setPanel(undefined);
      setNotice(message);
    });
  }

  // nnkienn: giữ ngày đang xem sau khi chọn nghỉ hoặc hoàn tác
  function changeRest(session: Session) {
    const skipped = !session.can_undo_skip;
    save(skipped ? copy.sessionStatus.skipped : copy.restored, async () => {
      const next = apiData(await nativeApi.PUT("/plans/{profile_id}/sessions/{session_id}/rest", {
        params: { path: { profile_id: profileId, session_id: session.id } }, body: { revision, skipped },
      }));
      setPicked(session.day);
      return next;
    });
  }

  // nnkienn: gửi ngay lựa chọn dời ngày, thêm bài hoặc đổi bài khi người dùng chạm
  function handleChoose(change: PlanChange, value: string) {
    const message = change.position === undefined ? copy.moved : change.position === "add" ? copy.added : copy.replaced;
    save(message, async () => {
      const next = await savePlanChange(nativeApi, change, value);
      if (change.position === undefined) setPicked(value);
      return next;
    });
  }

  // nnkienn: hoán đổi hai vị trí gốc kề nhau, dùng thứ tự mới từ backend sau khi lưu
  function handleReorder(session: Session, index: number, step: -1 | 1) {
    if (writing.current) return;
    setPanel(undefined);
    const positions = session.items.map(item => item.position);
    [positions[index], positions[index + step]] = [positions[index + step], positions[index]];
    save(copy.reordered, async () => apiData(await nativeApi.PUT("/plans/{profile_id}/sessions/{session_id}/order", {
      params: { path: { profile_id: profileId, session_id: session.id } }, body: { positions, revision },
    })));
  }

  // nnkienn: gửi đủ năm trường, giữ nguyên thông báo kiểm tra dữ liệu do backend trả về
  function handleSaveLoad(draft: Extract<Panel, { kind: "load" }>) {
    const { fields, position, revision, sessionId } = draft;
    save(copy.saved, async () => {
      const result = await nativeApi.PUT("/plans/{profile_id}/sessions/{session_id}/exercises/{position}/prescription", {
        params: { path: { profile_id: profileId, session_id: sessionId, position } },
        body: {
          sets: inputNumber(fields.sets), rep_min: inputNumber(fields.rep_min), rep_max: inputNumber(fields.rep_max),
          weight_kg: fields.weight_kg.trim() ? inputNumber(fields.weight_kg) : null,
          weight_step_kg: fields.weight_step_kg.trim() ? inputNumber(fields.weight_step_kg) : null,
          revision,
        },
      });
      const validation = result.error?.detail;
      if (result.response.status === 422 && Array.isArray(validation) && validation.length) {
        throw new FitApiError(422, validation.map(issue => issue.msg).join("\n"));
      }
      return apiData(result);
    });
  }

  // nnkienn: bỏ bài đúng vị trí và phiên bản mà người dùng vừa xác nhận
  function handleRemove(target: Extract<Panel, { kind: "remove" }>) {
    save(copy.removed, async () => apiData(await nativeApi.DELETE("/plans/{profile_id}/sessions/{session_id}/exercises/{position}", {
      params: { path: { profile_id: profileId, session_id: target.sessionId, position: target.position },
        query: { revision: target.revision } },
    })));
  }

  // nnkienn: hiển thị số hiệp, lần và mức tạ của bài theo ngôn ngữ đang dùng
  function formatLoad(rx: Item["prescription"]) {
    if (!rx) return copy.noLoad;
    const reps = rx.rep_min === rx.rep_max ? number.format(rx.rep_min)
      : `${number.format(rx.rep_min)}–${number.format(rx.rep_max)}`;
    const text = t.workout.prescription.replace("{sets}", number.format(rx.sets)).replace("{reps}", reps);
    return rx.weight_kg === null ? text : `${text}\n${copy.weightValue.replace("{weight}", number.format(rx.weight_kg))}`;
  }

  // nnkienn: hiển thị chip áp dụng ngay tại thẻ đang chỉnh
  function renderChoices(change: PlanChange) {
    const [label, empty] = change.position === undefined ? [copy.chooseDay, copy.noDays]
      : change.position === "add" ? [copy.chooseAddition, copy.noAdditions] : [copy.chooseExercise, copy.noExercises];
    return <View style={editorStyle}>
      <Text accessibilityRole="header" style={styles.header}>{label}</Text>
      {alert}
      {change.options.length ? <>
        <Text style={styles.muted}>{copy.tapToApply}</Text>
        <View style={ui.actions}>
          {change.options.map(option => <ButtonSurface key={option.value} {...locked} accessibilityLabel={option.label}
            testID={`week-plan.${change.path.session_id}.option-${option.value}`}
            onPress={() => handleChoose(change, option.value)}
            style={[styles.button, styles.secondary, ui.chip]} pressedStyle={styles.secondaryPressed}>
            <Text style={[styles.buttonText, styles.secondaryText]}>{option.label}</Text>
          </ButtonSurface>)}
        </View>
      </> : <Notice text={empty} />}
      <View style={ui.actions}>
        <Button {...locked} title={t.security.cancel} variant="secondary" onPress={handleCancel} />
      </View>
    </View>;
  }

  // nnkienn: giữ các thao tác chỉnh riêng cho buổi của ngày đang xem
  function renderSession(session: Session) {
    const here = activePanel?.sessionId === session.id ? activePanel : undefined;
    const sessionChoices = here?.kind === "choices" &&
      (here.change.position === undefined || here.change.position === "add") ? here.change : undefined;
    const testID = `week-plan.${session.id}`;
    return <View style={ui.session}>
      {!here && (session.editable || session.can_undo_skip) && <Button {...locked} variant="secondary"
        title={session.can_undo_skip ? copy.undoSkip : session.status === "today" ? copy.skipToday : copy.skipSession}
        onPress={() => changeRest(session)} />}
      {session.status === "ended" ? <Text style={styles.muted}>{t.workout.overviewTitles.ended}</Text>
        : session.status === "missed" && session.can_reschedule ? <>
          <Text style={styles.muted}>{copy.missedHint}</Text>
          {sessionChoices ? renderChoices(sessionChoices) : <Button {...locked} title={copy.moveDay} variant="secondary"
            testID={`${testID}.move-button`} onPress={() => handlePreview(session)} />}
        </> : session.status !== "skipped" && !session.editable && <Text style={styles.muted}>{copy.locked}</Text>}
      {session.items.map((item, index) => {
        const exerciseId = item.exercise_id;
        const pattern = t.plan.patterns[item.pattern];
        const name = item.name_vi ?? pattern;
        const mine = here?.kind === "choices" ? here.change.position === item.position ? here : undefined
          : here?.position === item.position ? here : undefined;
        const itemTestID = `${testID}.item-${item.position}`;
        return <View key={item.position} style={[ui.card, { backgroundColor: theme.background }]}>
          <View style={ui.itemHeader}>
            <Text style={[styles.muted, ui.number, { color: theme.primaryStrong, backgroundColor: theme.soft }]}>
              {number.format(index + 1)}
            </Text>
            <View style={ui.itemDetails}>
              <Text style={[styles.muted, { color: theme.primaryStrong }]}>{pattern}</Text>
              {exerciseId && <ButtonSurface {...locked} accessibilityRole="link" accessibilityLabel={name}
                testID={`${itemTestID}.exercise-link`}
                onPress={() => router.push({ pathname: "/exercise/[exerciseId]", params: { exerciseId } })}
                style={ui.link}>
                <Text style={styles.link}>{name}</Text>
              </ButtonSurface>}
              {exerciseId && <Text style={item.prescription ? styles.body : styles.muted}>{formatLoad(item.prescription)}</Text>}
              <Text style={styles.muted}>{item.explanation}</Text>
            </View>
          </View>
          {session.editable && <View style={ui.actions} accessibilityLabel={copy.actionsFor.replace("{name}", name)}>
            {exerciseId && <Button {...locked} title={copy.editLoad} variant="secondary"
              testID={`${itemTestID}.load-button`} onPress={() => handleOpenItem(session.id, item, "load")} />}
            <Button {...locked} title={copy.replace} variant="secondary" testID={`${itemTestID}.replace-button`}
              onPress={() => handlePreview(session, item.position)} />
            <ButtonSurface {...locked} accessibilityLabel={`${copy.remove}, ${name}`}
              testID={`${itemTestID}.remove-button`} onPress={() => handleOpenItem(session.id, item, "remove")}
              style={[ui.iconButton, styles.destructive]} pressedStyle={styles.destructivePressed}>
              <Icon name="trash" color={theme.danger} />
            </ButtonSurface>
            {session.items.length > 1 && <>
              <ButtonSurface {...locked} disabled={busy || index === 0} accessibilityLabel={copy.moveUp.replace("{name}", name)}
                testID={`${itemTestID}.up-button`} style={[ui.iconButton, styles.secondary]}
                onPress={() => handleReorder(session, index, -1)}>
                <Icon name="back" color={theme.text} style={{ transform: [{ rotate: "90deg" }] }} />
              </ButtonSurface>
              <ButtonSurface {...locked} disabled={busy || index === session.items.length - 1}
                accessibilityLabel={copy.moveDown.replace("{name}", name)}
                testID={`${itemTestID}.down-button`} style={[ui.iconButton, styles.secondary]}
                onPress={() => handleReorder(session, index, 1)}>
                <Icon name="back" color={theme.text} style={{ transform: [{ rotate: "-90deg" }] }} />
              </ButtonSurface>
            </>}
          </View>}
          {mine?.kind === "choices" && renderChoices(mine.change)}
          {mine?.kind === "load" && <View style={editorStyle}>
            <Text accessibilityRole="header" style={styles.header}>{copy.editLoad}</Text>
            <View style={[ui.actions, { alignItems: "flex-end" }]}>
              {fields.map(([field, label]) => <View key={field} style={ui.field}>
                <Text style={styles.muted}>{label}</Text>
                <TextInput accessibilityLabel={label} keyboardType={field.startsWith("weight") ? "decimal-pad" : "number-pad"}
                  style={styles.input} value={mine.fields[field]} editable={!busy}
                  onChangeText={value => setPanel({ ...mine, fields: { ...mine.fields, [field]: value } })} />
              </View>)}
            </View>
            <Text style={styles.muted}>{copy.weightHint}</Text>
            {alert}
            <View style={ui.actions}>
              <Button {...locked} title={copy.save} testID={`${itemTestID}.save-button`} onPress={() => handleSaveLoad(mine)} />
              <Button {...locked} title={t.security.cancel} variant="secondary" onPress={handleCancel} />
            </View>
          </View>}
          {mine?.kind === "remove" && <View style={[ui.editor, styles.destructive]}>
            <Text style={styles.body}>{copy.removeConfirm.replace("{name}", name)}</Text>
            {alert}
            <View style={ui.actions}>
              <Button {...locked} title={copy.remove} variant="destructive"
                testID={`${itemTestID}.confirm-remove-button`} onPress={() => handleRemove(mine)} />
              <Button {...locked} title={copy.keep} variant="secondary" onPress={handleCancel} />
            </View>
          </View>}
        </View>;
      })}
      {session.editable && sessionChoices && renderChoices(sessionChoices)}
      {session.editable && <View style={ui.actions}>
        <Button {...locked} title={copy.add} leadingIcon="plus" variant="secondary" testID={`${testID}.add-button`}
          onPress={() => handlePreview(session, "add")} />
        {session.can_reschedule && <Button {...locked} title={copy.move} variant="secondary" testID={`${testID}.move-button`}
          onPress={() => handlePreview(session)} />}
      </View>}
    </View>;
  }

  return <View style={styles.panel} accessibilityState={{ busy }}>
    <Text accessibilityRole="header" style={styles.header}>{t.plan.title}</Text>
    <Text style={styles.muted}>{t.plan.from} {formatPlanDate(plan.week_start, locale)}</Text>
    <View style={ui.days} accessibilityRole="tablist" accessibilityLabel={t.dashboard.weekDays}>
      {days.map(day => {
        const session = plan.sessions.find(item => item.day === day);
        // nnkienn: giữ mốc hôm nay trên ngày nghỉ hoặc buổi đã hoàn tất
        const dayStatus = session ? copy.sessionStatus[session.status] : copy.restDay;
        const labels = day === today && session?.status !== "today" ? [t.dashboard.today, dayStatus] : [dayStatus];
        const active = day === selected;
        const color = active ? theme.primaryText : theme.text;
        return <ButtonSurface key={day} {...locked} accessibilityRole="tab" accessibilityState={{ selected: active }}
          accessibilityLabel={`${formatPlanDate(day, locale)}, ${labels.join(", ")}`}
          testID={session ? `week-plan.${session.id}.expand-button` : undefined}
          style={[ui.day, { flexBasis: 62 * fontScale, backgroundColor: active ? theme.primary : theme.raised }]}
          onPress={() => { handleCancel(); setPicked(day); setNotice(""); }}>
          <Text style={[ui.dayLabel, { color }]}>{weekday.format(new Date(`${day}T00:00:00Z`))}</Text>
          <Text style={[styles.body, { color }]}>{number.format(Number(day.slice(8)))}</Text>
          {labels.map(label => <Text key={label} style={[ui.dayLabel, { color }]}>{label}</Text>)}
        </ButtonSurface>;
      })}
    </View>
    {!activePanel && alert}
    {notice ? <Notice text={notice} /> : null}
    {busy && <Notice text={t.loading} />}
    <Text accessibilityRole="header" style={styles.header}>{formatPlanDate(selected, locale)}</Text>
    {selectedSession ? renderSession(selectedSession) : <Text style={styles.muted}>{copy.restHint}</Text>}
  </View>;
}
