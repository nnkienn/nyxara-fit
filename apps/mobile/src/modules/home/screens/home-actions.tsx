import { router } from "expo-router";
import { useState } from "react";
import { Modal, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { type FitTheme } from "@nyxara-fit/shared";
import { useThemeStyle } from "@/components/ui/appearance";
import { useLanguage } from "@/components/localization/language";
import { Text } from "@/components/ui/typography";
import { ButtonSurface, useFitStyles } from "@/components/ui/primitives";
import { ExerciseQuestions } from "@/modules/exercises/components/exercise-questions";

// nnkienn: giữ bố cục và dùng màu từ cài đặt giao diện
const createUi = (theme: FitTheme) => StyleSheet.create({
  bar: {
    flexDirection: "row", alignItems: "stretch", alignSelf: "center", width: "96%", maxWidth: 520, backgroundColor: theme.surface,
    marginHorizontal: 10, marginTop: 3, borderRadius: 22, padding: 4, gap: 2,
    borderWidth: StyleSheet.hairlineWidth, borderColor: theme.surfaceBorder, boxShadow: "0 4px 16px #0d172126",
  },
  item: { flex: 1, minHeight: theme.buttonHeight, alignItems: "center", justifyContent: "flex-start", gap: 2, padding: 4 },
  selectedInk: { color: theme.primaryStrong },
  label: { color: theme.text, fontSize: 11, fontWeight: "700", textAlign: "center" },
  glyph: { color: theme.primaryStrong, fontSize: 21, lineHeight: 24, fontWeight: "700" },
  cameraBadge: {
    width: 32, height: 24, borderRadius: 8, backgroundColor: theme.raised, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border,
    justifyContent: "center", alignItems: "center",
  },
  cameraBody: { width: 23, height: 16, borderWidth: 2, borderColor: theme.primaryStrong, borderRadius: 4, alignItems: "center", justifyContent: "center" },
  cameraLens: { width: 8, height: 8, borderRadius: 4, borderWidth: 2, borderColor: theme.primaryStrong },
  scrim: { flex: 1, justifyContent: "flex-end", backgroundColor: "#0c0e0e52", paddingHorizontal: 12 },
  dialog: { maxHeight: "82%", backgroundColor: theme.surface, borderRadius: 23, overflow: "hidden" },
  heading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, padding: 8, paddingStart: 16, backgroundColor: theme.soft },
  body: { gap: 12, padding: 16 },
});

// nnkienn: đặt camera vào giữa bốn tác vụ hằng ngày và mở AI trong hộp thoại
export function HomeActions({ onToday }: { onToday: () => void }) {
  const ui = useThemeStyle(createUi);
  const styles = useFitStyles();
  const { t } = useLanguage();
  const { bottom } = useSafeAreaInsets();
  const [coach, setCoach] = useState(false);
  return <>
    <View style={[ui.bar, { marginBottom: Math.max(9, bottom) }]}>
      <ButtonSurface accessibilityLabel={t.dashboard.today} accessibilityState={{ selected: true }}
        onPress={onToday} style={[ui.item, styles.controlSelected]}>
        <Text accessible={false} style={[ui.glyph, ui.selectedInk]}>⌂</Text><Text style={[ui.label, ui.selectedInk]} numberOfLines={2}>{t.dashboard.today}</Text>
      </ButtonSurface>
      <ButtonSurface accessibilityLabel={t.dashboard.training} onPress={() => router.push("/workout")} style={ui.item}>
        <Text accessible={false} style={ui.glyph}>↔</Text><Text style={ui.label} numberOfLines={2}>{t.dashboard.training}</Text>
      </ButtonSurface>
      <ButtonSurface accessibilityLabel={t.journal.captureMeal} accessibilityHint={t.journal.mealPhotoHint}
        onPress={() => router.push({ pathname: "/journal", params: { capture: "meal" } })} style={ui.item}>
        <View style={ui.cameraBadge}><View style={ui.cameraBody}><View style={ui.cameraLens} /></View></View>
        <Text style={ui.label} numberOfLines={2}>{t.journal.captureMeal}</Text>
      </ButtonSurface>
      <ButtonSurface accessibilityLabel={t.journal.title} onPress={() => router.push("/journal")} style={ui.item}>
        <Text accessible={false} style={ui.glyph}>▤</Text><Text style={ui.label} numberOfLines={2}>{t.journal.title}</Text>
      </ButtonSurface>
      <ButtonSurface accessibilityLabel={t.coach.shortcut} onPress={() => setCoach(true)} style={ui.item}>
        <Text accessible={false} style={ui.glyph}>✦</Text><Text style={ui.label} numberOfLines={2}>{t.coach.shortcut}</Text>
      </ButtonSurface>
    </View>
    <Modal transparent visible={coach} onRequestClose={() => setCoach(false)}>
      <View style={[ui.scrim, { paddingBottom: Math.max(12, bottom) }]}>
        <View style={ui.dialog} accessibilityViewIsModal>
          <View style={ui.heading}>
            <Text accessibilityRole="header" style={styles.header}>{t.coach.shortcut}</Text>
            <ButtonSurface accessibilityLabel={t.coach.closeChat} onPress={() => setCoach(false)} style={[styles.iconButton, styles.secondary]}>
              <Text style={ui.glyph}>×</Text>
            </ButtonSurface>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={ui.body}>
            <Text style={styles.muted}>{t.coach.askHint}</Text>
            <ExerciseQuestions embedded />
          </ScrollView>
        </View>
      </View>
    </Modal>
  </>;
}
