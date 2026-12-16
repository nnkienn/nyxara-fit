import { type ComponentRef, useMemo, useRef, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  formatClock, parseClock, reminderHours, reminderMinutes, stepClockMinute,
  type FitTheme,
} from "@nyxara-fit/shared";
import { useReduceMotion } from "@/components/a11y/system";
import { useLanguage } from "@/components/localization/language";
import { useFitAppearance, useThemeStyle } from "@/components/ui/appearance";
import { Button, ButtonSurface, Icon, useFitStyles } from "@/components/ui/primitives";
import { fitDisplayFont, Text } from "@/components/ui/typography";

const optionHeight = 48;

// nnkienn: hộp thoại chọn giờ 24h cho Expo Go, dùng chung ngôn ngữ màu với web
const createPickerStyles = (theme: FitTheme) => StyleSheet.create({
  trigger: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10,
    minHeight: 52, paddingHorizontal: 14, paddingVertical: 10,
    borderRadius: 15, borderWidth: 1.5, borderColor: theme.inputBorder, backgroundColor: theme.background,
  },
  triggerCompact: { minHeight: 46, borderRadius: 12, backgroundColor: theme.surface },
  triggerLarge: { minHeight: 58 },
  triggerText: {
    fontFamily: fitDisplayFont, fontSize: 21, fontWeight: "700",
    color: theme.text, fontVariant: ["tabular-nums"],
  },
  triggerTextCompact: { fontSize: 17 },
  triggerTextLarge: { fontSize: 26 },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: theme.ink + "88" },
  backdropTap: { flex: 1 },
  sheet: {
    width: "100%", maxWidth: 460, alignSelf: "center", gap: 14,
    padding: 18, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    backgroundColor: theme.surface, borderWidth: 1, borderBottomWidth: 0, borderColor: theme.surfaceBorder,
  },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  preview: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10,
    paddingHorizontal: 12, paddingVertical: 10, borderRadius: 18,
    backgroundColor: theme.background, borderWidth: 1, borderColor: theme.border,
  },
  readout: {
    fontFamily: fitDisplayFont, fontSize: 34, lineHeight: 38, fontWeight: "700",
    letterSpacing: -.8, color: theme.text, fontVariant: ["tabular-nums"],
  },
  stepBtn: {
    minWidth: 50, minHeight: 44, paddingHorizontal: 10, alignItems: "center", justifyContent: "center",
    borderRadius: 12, borderWidth: 1.5, borderColor: theme.inputBorder, backgroundColor: theme.surface,
  },
  stepText: { fontFamily: fitDisplayFont, fontSize: 14, fontWeight: "700", color: theme.text },
  columns: { flexDirection: "row", gap: 12 },
  col: { flex: 1, gap: 6 },
  colLabel: { fontSize: 12, fontWeight: "700", letterSpacing: .5, textTransform: "uppercase", textAlign: "center", color: theme.muted },
  list: {
    height: 224, borderRadius: 16, borderWidth: 1, borderColor: theme.border,
    backgroundColor: theme.background,
  },
  listContent: { padding: 6, gap: 4 },
  option: {
    minHeight: 44, alignItems: "center", justifyContent: "center",
    borderRadius: 11, borderWidth: 1.5, borderColor: "transparent",
  },
  optionSelected: { borderColor: theme.primary, backgroundColor: theme.accent },
  optionText: { fontFamily: fitDisplayFont, fontSize: 17, fontWeight: "600", color: theme.text, fontVariant: ["tabular-nums"] },
  optionTextSelected: { color: theme.accentText, fontWeight: "700" },
  actions: { flexDirection: "row", gap: 10 },
  actionBtn: { flex: 1 },
});

export function TimePicker({
  label,
  value,
  fallback = "18:00",
  disabled = false,
  compact = false,
  large = false,
  onChange,
}: {
  label: string;
  value: string;
  fallback?: string;
  disabled?: boolean;
  compact?: boolean;
  large?: boolean;
  onChange: (next: string) => void;
}) {
  const { t } = useLanguage();
  const copy = t.settings.reminders;
  const styles = useFitStyles();
  const pStyles = useThemeStyle(createPickerStyles);
  const { theme } = useFitAppearance();
  const reduce = useReduceMotion();
  const { bottom } = useSafeAreaInsets();
  const hourScroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const minuteScroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(() => parseClock(value, fallback));

  const minuteChoices = useMemo(() => {
    if (reminderMinutes.includes(draft.minute)) return reminderMinutes;
    return [...reminderMinutes, draft.minute].sort((a, b) => a - b);
  }, [draft.minute]);

  function openPicker() {
    if (disabled) return;
    const initial = parseClock(value, fallback);
    setDraft(initial);
    setOpen(true);
    requestAnimationFrame(() => {
      const minuteIndex = (reminderMinutes.includes(initial.minute)
        ? reminderMinutes : [...reminderMinutes, initial.minute].sort((a, b) => a - b)).indexOf(initial.minute);
      hourScroll.current?.scrollTo({ y: Math.max(0, initial.hour * optionHeight - optionHeight * 1.5), animated: false });
      minuteScroll.current?.scrollTo({ y: Math.max(0, minuteIndex * optionHeight - optionHeight * 1.5), animated: false });
    });
  }

  function apply() {
    onChange(formatClock(draft.hour, draft.minute));
    setOpen(false);
  }

  const display = value || "--:--";

  return <>
    <ButtonSurface
      disabled={disabled}
      accessibilityLabel={`${label}: ${display}. ${copy.pickTime}`}
      onPress={openPicker}
      style={[pStyles.trigger, compact && pStyles.triggerCompact, large && pStyles.triggerLarge]}
    >
      <Text style={[pStyles.triggerText, compact && pStyles.triggerTextCompact, large && pStyles.triggerTextLarge]}>
        {display}
      </Text>
      <Icon name="history" size={large ? 22 : 18} color={theme.muted} />
    </ButtonSurface>

    <Modal transparent animationType={reduce ? "none" : "slide"} visible={open}
      onRequestClose={() => setOpen(false)}>
      <View accessibilityViewIsModal onAccessibilityEscape={() => setOpen(false)} style={pStyles.backdrop}>
        <Pressable accessibilityLabel={t.journal.cancel} style={pStyles.backdropTap} onPress={() => setOpen(false)} />
        <View style={[pStyles.sheet, { paddingBottom: Math.max(18, bottom + 12) }]}>
          <View style={pStyles.head}>
            <Text accessibilityRole="header" style={large ? styles.title : styles.header}>{label}</Text>
            <ButtonSurface accessibilityLabel={t.journal.cancel} onPress={() => setOpen(false)} style={styles.iconButton}>
              <Icon name="close" size={20} color={theme.text} />
            </ButtonSurface>
          </View>

          <View style={pStyles.preview}>
            <ButtonSurface accessibilityLabel={copy.earlierMinute} style={pStyles.stepBtn}
              onPress={() => setDraft(current => stepClockMinute(current.hour, current.minute, -1))}>
              <Text style={pStyles.stepText}>-1</Text>
            </ButtonSurface>
            <Text style={pStyles.readout}>{formatClock(draft.hour, draft.minute)}</Text>
            <ButtonSurface accessibilityLabel={copy.laterMinute} style={pStyles.stepBtn}
              onPress={() => setDraft(current => stepClockMinute(current.hour, current.minute, 1))}>
              <Text style={pStyles.stepText}>+1</Text>
            </ButtonSurface>
          </View>

          <View style={pStyles.columns}>
            <View style={pStyles.col}>
              <Text style={pStyles.colLabel}>{copy.hour}</Text>
              <ScrollView ref={hourScroll} style={pStyles.list} contentContainerStyle={pStyles.listContent}>
                {reminderHours.map(hour => {
                  const selected = draft.hour === hour;
                  return <ButtonSurface key={hour} accessibilityLabel={`${copy.hour} ${String(hour).padStart(2, "0")}`}
                    accessibilityState={{ selected }} onPress={() => setDraft(current => ({ ...current, hour }))}
                    style={[pStyles.option, selected && pStyles.optionSelected]}>
                    <Text style={[pStyles.optionText, selected && pStyles.optionTextSelected]}>
                      {String(hour).padStart(2, "0")}
                    </Text>
                  </ButtonSurface>;
                })}
              </ScrollView>
            </View>

            <View style={pStyles.col}>
              <Text style={pStyles.colLabel}>{copy.minute}</Text>
              <ScrollView ref={minuteScroll} style={pStyles.list} contentContainerStyle={pStyles.listContent}>
                {minuteChoices.map(minute => {
                  const selected = draft.minute === minute;
                  return <ButtonSurface key={minute} accessibilityLabel={`${copy.minute} ${String(minute).padStart(2, "0")}`}
                    accessibilityState={{ selected }} onPress={() => setDraft(current => ({ ...current, minute }))}
                    style={[pStyles.option, selected && pStyles.optionSelected]}>
                    <Text style={[pStyles.optionText, selected && pStyles.optionTextSelected]}>
                      {String(minute).padStart(2, "0")}
                    </Text>
                  </ButtonSurface>;
                })}
              </ScrollView>
            </View>
          </View>

          <View style={pStyles.actions}>
            <Button style={pStyles.actionBtn} title={t.journal.cancel} variant="secondary" large={large}
              onPress={() => setOpen(false)} />
            <Button style={pStyles.actionBtn} title={copy.applyTime} large={large} onPress={apply} />
          </View>
        </View>
      </View>
    </Modal>
  </>;
}
