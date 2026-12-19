import { router } from "expo-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Image, StyleSheet, View } from "react-native";
import { useAnnounce, useReduceMotion } from "@/components/a11y/system";
import { Text, TextInput } from "@/components/ui/typography";
import {
  apiData, invalidProfileFields, planReviewDetails, profileChoices, profileDraft, profileFieldError, profileFieldLabels, profileFieldVisible,
  profileRequest, profileWizardSteps, type FitTheme, type components, type ProfileDraft, type ProfileField,
} from "@nyxara-fit/shared";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { useFitAppearance, useThemeStyle } from "@/components/ui/appearance";
import { nativeApi, nativeError } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { ButtonSurface, Button, dawnGradient, Icon, Notice, Screen, useFitStyles } from "@/components/ui/primitives";
import { LegalLinks } from "./legal-links";
import { fitMascot, FitMascotActivity } from "./fit-mascot-activity";

type Status = components["schemas"]["HealthStatus"];
type Screening = components["schemas"]["ScreeningInput"];
type SaveProps = { id: string; simple: boolean; onSaved: () => Promise<void> };

// nnkienn: dùng chung khung hồ sơ, sàng lọc và xem lại lộ trình trên native
function CoachWizard({ children, animate = false, compact = false }: { children: ReactNode; animate?: boolean; compact?: boolean }) {
  const coach = useThemeStyle(createCoach);
  const opacity = useRef(new Animated.Value(1)).current;
  const reduceMotion = useReduceMotion();
  useEffect(() => {
    if (!animate || reduceMotion) { opacity.setValue(1); return; }
    opacity.setValue(.55);
    const motion = Animated.timing(opacity, { toValue: 1, duration: 240, useNativeDriver: true });
    motion.start();
    return () => motion.stop();
  }, [animate, opacity, reduceMotion]);
  return <Screen compact={compact}><View style={coach.wizard}>
    <View style={coach.wizardBand} accessible={false} />
    <Animated.View style={[coach.wizardCard, compact && coach.compactCard, { opacity }]}>{children}</Animated.View>
  </View></Screen>;
}

// nnkienn: nhận diện người hướng dẫn và lời dẫn theo bước trên app
export function CoachHeader({ title, hint, simple }: { title: string; hint: string; simple: boolean }) {
  const coach = useThemeStyle(createCoach);
  const styles = useFitStyles();
  const { t } = useLanguage();
  return <View style={coach.header}>
    <View style={coach.identity}>
      <Image source={fitMascot} style={coach.mark} accessible={false} />
      <Text style={[simple ? styles.simpleBody : styles.body, coach.identityLabel]}>{t.coach.name}</Text>
    </View>
    <View style={coach.header}>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      {hint ? <Text style={simple ? styles.simpleBody : styles.body}>{hint}</Text> : null}
    </View>
  </View>;
}

// nnkienn: căn tin nhắn theo người nói, hiển thị câu vừa gửi trong phiên hiện tại
export function CoachBubble({ text, simple = false, reply = false }: { text: string; simple?: boolean; reply?: boolean }) {
  const coach = useThemeStyle(createCoach);
  const styles = useFitStyles();
  const { t } = useLanguage();
  return <View style={[coach.incoming, reply && coach.outgoing]}>
    <View style={coach.speaker}>
      {!reply && <Image source={fitMascot} style={coach.speakerMark} accessible={false} />}
      <Text style={[simple ? styles.simpleBody : styles.muted, coach.identityLabel]}>{reply ? t.coach.you : t.coach.name}</Text>
    </View>
    <Text style={simple ? styles.simpleBody : styles.body}>{text}</Text>
  </View>;
}

// nnkienn: xin đồng ý trước khi thu thập dữ liệu cá nhân, có ô tích chọn ở chế độ Tiêu chuẩn và thông tin bên kiểm soát từ backend
export function CoachConsent({ id, version, controller, simple, onSaved }: SaveProps & {
  version: string; controller?: Status["data_controller"];
}) {
  const coach = useThemeStyle(createCoach);
  const styles = useFitStyles();
  const { t, easy } = useLanguage();
  const copy = simple ? easy.consent : t.consent;
  const controllerName = controller?.name?.trim() || t.brand;
  const controllerEmail = controller?.contact_email?.trim() || copy.contactUnset;
  const controllerLine = copy.controller
    .replace("{controller}", () => controllerName)
    .replace("{email}", () => controllerEmail);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirm, dialog] = useConfirmDialog();
  // nnkienn: ghi đúng phiên bản đồng ý khi người dùng chủ động tích chọn hoặc xác nhận
  async function agree() {
    if (busy) return;
    if (!simple && !checked) {
      setError(t.consent.required);
      return;
    }
    if (simple && await confirm({
      title: copy.choice, actionLabel: copy.action, cancelLabel: t.security.cancel, large: true,
    }) !== "confirmed") return;
    setBusy(true);
    setError("");
    try {
      apiData(await nativeApi.PUT("/profiles/{profile_id}/health-consent", {
        params: { path: { profile_id: id } }, body: { version },
      }));
      await onSaved();
    } catch (failure) {
      setError(nativeError(failure, t));
    } finally {
      setBusy(false);
    }
  }

  return <CoachWizard>
    {dialog}
    <Text accessibilityRole="header" style={simple ? styles.title : coach.title}>{copy.title}</Text>
    <Text style={simple ? styles.simpleBody : styles.body}>{copy.body}</Text>
    {/* nnkienn: hiển thị tên bên kiểm soát và email liên hệ từ backend */}
    <Text style={simple ? styles.simpleBody : styles.muted}>{controllerLine}</Text>
    <LegalLinks simple={simple} />
    {!simple && <CoachOption multiple label={copy.choice} selected={checked} simple={false} busy={busy}
      onPress={() => { setChecked(value => !value); setError(""); }} />}
    {error ? <Notice text={error} alert large={simple} /> : null}
    <Button title={busy ? t.loading : copy.action} onPress={agree} disabled={busy || (!simple && !checked)} large={simple} />
  </CoachWizard>;
}

// nnkienn: nhập hồ sơ theo sáu nhóm, dùng tùy chọn và ngày máy chủ từ backend
export function CoachProfile({ id, previous, options, today, simple, onSaved }: SaveProps & {
  previous?: Status["health"]; options?: Status["options"]; today?: string;
}) {
  const coach = useThemeStyle(createCoach);
  const styles = useFitStyles();
  const { t } = useLanguage();
  const { announce } = useAnnounce();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState(() => profileDraft(previous, options));
  const [invalid, setInvalid] = useState<ProfileField[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lastStep = useRef(0);
  const steps = profileWizardSteps(simple);
  const group = steps[step];
  const copy = t.coach.steps[group.id];
  const singleField = simple && group.fields.length === 1;
  const title = singleField ? t.profileForm[profileFieldLabels[group.fields[0]]] : copy.question;
  const progress = t.coach.profileProgress.replace("{current}", String(step + 1)).replace("{total}", String(steps.length));

  useEffect(() => {
    if (lastStep.current !== step) announce(progress + ". " + title);
    lastStep.current = step;
  }, [announce, step, progress, title]);

  // nnkienn: lưu một lần sau bước cuối và báo lỗi ngay dưới trường đang nhập
  async function advance() {
    if (busy) return;
    const invalidFields = invalidProfileFields(draft, group.fields, options, today);
    setInvalid(invalidFields);
    setError("");
    if (invalidFields.length) {
      announce(profileFieldError(t, invalidFields[0]));
      return;
    }
    if (step < steps.length - 1) {
      setStep(step + 1);
      return;
    }
    setBusy(true);
    try {
      apiData(await nativeApi.PUT("/profiles/{profile_id}/health", {
        params: { path: { profile_id: id } }, body: profileRequest(draft, previous),
      }));
      await onSaved();
    } catch (failure) {
      setError(nativeError(failure, { error: t.coach.saveProfileError, sessionExpired: t.sessionExpired }));
    } finally {
      setBusy(false);
    }
  }

  return <CoachWizard key={step} animate={!simple} compact={!simple}>
    <WizardProgress step={step} total={steps.length} title={t.setup.steps[1]} label={progress} simple={simple} />
    <View style={coach.header}>
      <View style={coach.headingRow}>
        <Text accessibilityRole="header" style={[coach.title, coach.optionLabel]}>{title}</Text>
        {!simple && <Image source={fitMascot} accessible={false} style={coach.guideMark} />}
      </View>
      {!singleField && <Text style={simple ? styles.simpleBody : styles.muted}>{copy.hint}</Text>}
    </View>
    {group.fields.filter(field => profileFieldVisible(draft, field)).map(field =>
      <CoachField key={field} field={field} draft={draft} options={options} simple={simple} busy={busy}
          invalid={invalid.includes(field)} onChange={value => {
            setDraft(current => ({ ...current, [field]: value }));
            setInvalid(current => current.filter(name => name !== field));
            setError("");
          }} />)}
    {error ? <Notice text={error} alert large={simple} /> : null}
    <View style={coach.actions}>
      <Button title={busy ? t.loading : step === steps.length - 1 ? t.profileForm.save : t.coach.continue}
        onPress={advance} disabled={busy} large={simple} />
      {step > 0 && <Button title={t.coach.back} variant="secondary" disabled={busy} large={simple}
        onPress={() => { setError(""); setInvalid([]); setStep(step - 1); }} />}
    </View>
  </CoachWizard>;
}

// nnkienn: dùng cùng bố cục tiến độ cho hồ sơ và sàng lọc
function WizardProgress({ step, total, title, label, simple }: { step: number; total: number; title: string; label: string; simple: boolean }) {
  const coach = useThemeStyle(createCoach);
  const styles = useFitStyles();
  return <View style={coach.progress} accessibilityRole="progressbar"
    accessibilityValue={{ min: 0, max: total, now: step + 1, text: label }}>
    <View style={coach.progressHeader}>
      <Text style={[simple ? styles.simpleBody : styles.body, coach.identityLabel]}>{title}</Text>
      <Text style={[simple ? styles.simpleBody : styles.muted, coach.progressCount]}>{step + 1} / {total}</Text>
    </View>
    <View style={coach.track}>
      {Array.from({ length: total }, (_, index) => <View key={index} style={[coach.segment, index <= step && coach.fill]} />)}
    </View>
  </View>;
}

// nnkienn: trình bày lựa chọn có trạng thái đọc được bằng VoiceOver và TalkBack
function CoachOption({ label, hint, selected, multiple = false, custom = false, simple, busy, onPress }: {
  label: string; hint?: string; selected: boolean; multiple?: boolean; custom?: boolean; simple: boolean; busy: boolean; onPress: () => void;
}) {
  const { theme } = useFitAppearance();
  const coach = useThemeStyle(createCoach);
  const styles = useFitStyles();
  return <ButtonSurface accessibilityRole={multiple ? "checkbox" : "radio"} accessibilityLabel={label}
    accessibilityHint={hint} accessibilityState={{ checked: selected }} onPress={onPress} disabled={busy}
    style={[coach.option, hint && coach.optionWithHint, simple && styles.large, custom && coach.custom, selected && coach.selected]}>
    <View style={coach.optionLabel}>
      <Text style={[simple ? styles.simpleBody : styles.body, coach.fieldLabel]}>{label}</Text>
      {hint && <Text style={styles.muted}>{hint}</Text>}
    </View>
    <View style={[coach.choiceMark, multiple && coach.choiceSquare, selected && coach.choiceChecked]} accessible={false}>
      {selected ? <Icon name="check" size={16} color={theme.primaryText} /> : custom && <Icon name="plus" size={16} color={theme.text} />}
    </View>
  </ButtonSurface>;
}

// nnkienn: dùng nhãn và quy tắc kiểm tra chung cho các trường native
function CoachField({ field, draft, options: fieldOptions, invalid, simple, busy, onChange }: {
  field: ProfileField; draft: ProfileDraft; options?: Status["options"]; invalid: boolean; simple: boolean; busy: boolean;
  onChange: (value: string | string[]) => void;
}) {
  const { theme } = useFitAppearance();
  const coach = useThemeStyle(createCoach);
  const styles = useFitStyles();
  const { t } = useLanguage();
  const [expanded, setExpanded] = useState(false);
  const label = t.profileForm[profileFieldLabels[field]];
  const choices = profileChoices(t, field, fieldOptions);
  const hints: Record<string, string> | undefined = field === "goal" ? t.profileForm.goalHints
    : field === "setting" ? t.profileForm.settingHints : undefined;
  const value = draft[field];
  const multiple = Array.isArray(value);
  const body = simple ? styles.simpleBody : styles.body;
  const options = choices && <View style={coach.options} accessibilityRole={multiple ? undefined : "radiogroup"} accessibilityLabel={label}>
    {Object.entries(choices).map(([key, name]) => <CoachOption key={key} label={name} simple={simple} busy={busy} custom={key === "other"}
      hint={simple ? undefined : hints?.[key]}
      multiple={multiple} selected={multiple ? value.includes(key) : value === key}
      onPress={() => onChange(multiple ? value.includes(key) ? value.filter(option => option !== key) : [...value, key] : key)} />)}
  </View>;
  if (field === "equipment") return <View style={coach.options}>
    <ButtonSurface accessibilityState={{ expanded }} disabled={busy}
      onPress={() => setExpanded(open => !open)} style={[coach.option, simple && styles.large]}>
      <Text style={[body, coach.optionLabel]}>{t.coach.gearDetails}{multiple && value.length > 0 ? ` (${value.length})` : ""}</Text>
      <Icon name="back" color={theme.text} style={{ transform: [{ rotate: expanded ? "90deg" : "-90deg" }] }} />
    </ButtonSurface>
    {expanded && options}
  </View>;

  const note = field === "goal_note" || field === "setting_note";
  const hint = field === "birth_date" ? t.coach.birthFormat : field === "preferred_time" ? t.coach.timeFormat : undefined;
  const decimal = field === "height_cm" || field === "weight_kg";
  return <View style={[coach.options, note && coach.note]}>
    {!hints && <Text style={[body, coach.fieldLabel]}>{label}
      {field === "setting_note" && draft.setting === "park" ? ` (${t.profileForm.optional})` : ""}</Text>}
    {options || <>
      {hint && <Text style={simple ? styles.simpleBody : styles.muted}>{hint}</Text>}
      <TextInput accessibilityLabel={label} accessibilityHint={hint} value={String(value)} editable={!busy}
        placeholder={note ? field === "goal_note" ? t.profileForm.goalExample : t.profileForm.settingExample : undefined}
        placeholderTextColor={theme.muted}
        onChangeText={text => onChange(decimal ? text.replace(",", ".") : text)}
        autoCapitalize={note ? "sentences" : "none"} autoCorrect={note} keyboardType={decimal ? "decimal-pad" : "default"}
        autoComplete={field === "birth_date" ? "birthdate-full" : undefined}
        maxLength={note ? 160 : field === "birth_date" ? 10 : field === "preferred_time" ? 5 : 6}
        style={[styles.input, simple && styles.simpleInput, invalid && { borderColor: theme.danger }]} />
    </>}
    {invalid && <Text accessibilityRole="alert" style={[body, styles.dangerText]}>{profileFieldError(t, field)}</Text>}
  </View>;
}

// nnkienn: danh sách câu sàng lọc đọc từ cấu hình backend, có xác nhận khi đổi kết quả ở Đơn giản
export function CoachScreening({ id, questions, simple, onSaved, confirmChange }: SaveProps & {
  questions?: NonNullable<Status["options"]>["screening_questions"]; confirmChange: boolean;
}) {
  const coach = useThemeStyle(createCoach);
  const styles = useFitStyles();
  const { t } = useLanguage();
  const [askConfirmation, dialog] = useConfirmDialog();
  const [selected, setSelected] = useState<Partial<Screening>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const questionKeys: readonly (keyof Screening)[] = questions?.length
    ? questions : (Object.keys(t.screening.questions) as (keyof Screening)[]);
  const entries = questionKeys.map(key => [key, t.screening.questions[key]] as [keyof Screening, string]);
  const action = Object.values(selected).some(Boolean) ? t.screening.action : t.screening.none;

  // nnkienn: gửi đủ chín giá trị khi xác nhận, không phân loại trên máy
  async function submit() {
    if (busy) return;
    if (confirmChange && await askConfirmation({
      title: t.screening.confirm, cancelLabel: t.security.cancel, actionLabel: action, large: simple,
    }) !== "confirmed") return;
    setBusy(true);
    setError("");
    try {
      const body = Object.fromEntries(entries.map(([key]) => [key, !!selected[key]])) as Screening;
      apiData(await nativeApi.POST("/profiles/{profile_id}/screening", {
        params: { path: { profile_id: id } }, body,
      }));
      await onSaved();
    } catch (failure) {
      setError(nativeError(failure, t));
    } finally {
      setBusy(false);
    }
  }

  return <CoachWizard compact>
    {dialog}
    <Text accessibilityRole="header" style={coach.title}>{t.screening.title}</Text>
    <Text style={simple ? styles.simpleBody : styles.body}>{t.screening.hint}</Text>
    <View style={coach.options}>
      {entries.map(([key, label]) => <CoachOption key={key} multiple simple={simple} busy={busy}
        label={label} selected={!!selected[key]}
        onPress={() => setSelected(current => ({ ...current, [key]: !current[key] }))} />)}
    </View>
    {error ? <Notice text={error} alert large={simple} /> : null}
    <Button title={busy ? t.loading : action} onPress={submit} disabled={busy} large={simple} />
  </CoachWizard>;
}

// nnkienn: gom phần xem lại và hai hành động vào một màn trên điện thoại
export function PlanReview({ status, simple, error, busy, onCreate, onEdit }: {
  status: Status; simple: boolean; error: string; busy: boolean; onCreate: () => void; onEdit: () => void;
}) {
  const coach = useThemeStyle(createCoach);
  const styles = useFitStyles();
  const { t, easy } = useLanguage();
  const body = simple ? styles.simpleBody : styles.body;
  return <CoachWizard compact>
    <Text accessibilityRole="header" style={coach.title}>{t.setup.ready}</Text>
    {status.health && <View style={coach.reviewDetails}>
      {planReviewDetails(t, status.health).map(({ label, value }) =>
        <View key={label} style={[coach.reviewRow, !simple && coach.reviewInline]}>
          <Text style={[simple ? body : styles.muted, !simple && coach.reviewLabel]}>{label}</Text>
          <Text style={[body, coach.reviewValue]}>{value}</Text>
        </View>)}
    </View>}
    {status.screening && <Notice text={status.screening.advice} large={simple} />}
    {error ? <Notice text={error} alert large={simple} /> : null}
    <View style={[coach.reviewActions, !simple && coach.reviewInline]}>
      <View style={!simple && coach.reviewButton}><Button title={simple ? easy.makePlan : t.plan.create}
        large={simple} onPress={onCreate} disabled={busy} /></View>
      {!simple && <View style={coach.reviewButton}><Button title={t.profileForm.edit}
        variant="secondary" disabled={busy} onPress={onEdit} /></View>}
    </View>
  </CoachWizard>;
}

// nnkienn: báo trạng thái tạo lộ trình và đưa người dùng vào lịch khi hoàn tất
export function PlanBuildStatus({ simple, onOpen }: { simple: boolean; onOpen?: () => void }) {
  const coach = useThemeStyle(createCoach);
  const styles = useFitStyles();
  const { t } = useLanguage();
  const { announce, liveRegion } = useAnnounce();
  const title = onOpen ? t.setup.created : t.setup.creating;
  const lastTitle = useRef<string>(undefined);
  useEffect(() => {
    if (lastTitle.current !== title && (!lastTitle.current || !liveRegion)) announce(title);
    lastTitle.current = title;
  }, [announce, liveRegion, title]);

  return <CoachWizard compact>
    <FitMascotActivity complete={Boolean(onOpen)} />
    <Text accessibilityRole="header" accessibilityLiveRegion={liveRegion} style={[coach.title, coach.center]}>{title}</Text>
    <Text style={[simple ? styles.simpleBody : styles.body, coach.center]}>
      {onOpen ? t.setup.createdHint : t.setup.creatingHint}
    </Text>
    {onOpen && <Button title={t.setup.openPlan} onPress={onOpen} large={simple} />}
    {onOpen && <Button title={t.settings.reminders.intro} onPress={() => router.push("/notifications")}
      large={simple} variant="secondary" />}
  </CoachWizard>;
}

// nnkienn: giữ bố cục và dùng màu từ cài đặt giao diện
const createCoach = (theme: FitTheme) => StyleSheet.create({
  header: { gap: 9 },
  wizard: { gap: 12, width: "100%", maxWidth: 640, alignSelf: "center" },
  wizardBand: { ...dawnGradient(theme), height: 8, borderRadius: theme.buttonRadius },
  wizardCard: { gap: 18, backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1, borderRadius: 24, padding: 16 },
  compactCard: { gap: 12 },
  reviewDetails: { borderTopWidth: 1, borderTopColor: theme.border },
  reviewRow: { gap: 4, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: theme.border },
  reviewInline: { flexDirection: "row", alignItems: "center", flexWrap: "wrap" },
  reviewLabel: { flexBasis: 105, flexGrow: 1 },
  reviewValue: { flexShrink: 1, fontWeight: "800" },
  reviewActions: { gap: 8 },
  reviewButton: { flexGrow: 1, flexBasis: 125 },
  title: { color: theme.text, fontSize: 29, fontWeight: "800", letterSpacing: -.8 },
  headingRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  guideMark: { width: 44, height: 44, resizeMode: "contain" },
  actions: { gap: 10, borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 12 },
  center: { textAlign: "center" },
  incoming: {
    alignSelf: "flex-start", maxWidth: "94%", gap: 4, backgroundColor: theme.surface,
    borderWidth: 1, borderColor: theme.border, borderRadius: 16, borderTopLeftRadius: 5, padding: 12,
  },
  outgoing: {
    alignSelf: "flex-end", backgroundColor: theme.soft, borderColor: theme.soft,
    borderTopLeftRadius: 16, borderTopRightRadius: 5,
  },
  identity: { flexDirection: "row", alignItems: "center", gap: 9, marginBottom: 4 },
  speaker: { flexDirection: "row", alignItems: "center", gap: 5 },
  speakerMark: { width: 22, height: 22, resizeMode: "contain" },
  identityLabel: { color: theme.primaryStrong, fontWeight: "700", flexShrink: 1 },
  mark: { width: 42, height: 42, resizeMode: "contain" },
  progress: { gap: 5 },
  progressHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  progressCount: { fontVariant: ["tabular-nums"], fontWeight: "700" },
  track: { flexDirection: "row", gap: 4 },
  segment: { flex: 1, height: 6, borderRadius: 3, backgroundColor: theme.soft },
  fill: { backgroundColor: theme.primaryStrong },
  fieldLabel: { fontWeight: "800" },
  options: { gap: 8 },
  note: { backgroundColor: theme.soft, padding: 10, borderRadius: 15 },
  option: {
    flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, padding: 12,
    borderColor: theme.border, borderWidth: 1, borderRadius: 15, backgroundColor: theme.background,
  },
  optionWithHint: { minHeight: 65 },
  custom: { backgroundColor: theme.surface },
  selected: { borderColor: theme.primaryStrong, backgroundColor: theme.soft },
  optionLabel: { flex: 1 },
  choiceMark: { width: 22, height: 22, justifyContent: "center", alignItems: "center", borderRadius: 11,
    borderWidth: 1, borderColor: theme.inputBorder },
  choiceSquare: { borderRadius: 5 },
  choiceChecked: { backgroundColor: theme.primaryStrong, borderColor: theme.primaryStrong },
});
