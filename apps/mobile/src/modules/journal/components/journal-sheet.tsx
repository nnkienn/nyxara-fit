import { type ReactNode } from "react";
import { KeyboardAvoidingView,Modal,Platform,Pressable,ScrollView,View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/ui/typography";
import { useReduceMotion } from "@/components/a11y/system";
import { useLanguage } from "@/components/localization/language";
import { ButtonSurface,Icon,useFitStyles } from "@/components/ui/primitives";
import { useFitAppearance } from "@/components/ui/appearance";
import { useNutritionStyles } from "../components/nutrition-summary";

// nnkienn: biểu mẫu ghi nhật ký mở từ đáy và cuộn được khi bàn phím hiện
export function JournalSheet({ title, date, back, close, locked, children, footer }: {
  title: string; date?: string; back?: () => void; close: () => void; locked: boolean; children: ReactNode; footer?: ReactNode;
}) {
  const ui = useNutritionStyles();
  const styles = useFitStyles();
  const { t } = useLanguage();
  const { theme } = useFitAppearance();
  const reduce = useReduceMotion();
  const { bottom } = useSafeAreaInsets();
  return <Modal transparent animationType={reduce ? "none" : "slide"} onRequestClose={() => { if (!locked) (back ?? close)(); }}>
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={ui.scrim}>
      <Pressable style={ui.scrimTap} onPress={close} disabled={locked} accessible={false} />
      <View style={[ui.sheet, { paddingBottom: Math.max(12, bottom) }]} accessibilityViewIsModal>
        <View style={ui.sheetHeading}>
          {back && <ButtonSurface accessibilityLabel={t.back} onPress={back} disabled={locked} style={styles.iconButton}>
            <Icon name="back" color={theme.text} />
          </ButtonSurface>}
          <View style={{ flex: 1, gap: 4 }}>
            <Text accessibilityRole="header" style={styles.header}>{title}</Text>
            {date && <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Icon name="calendar" size={16} color={theme.muted} />
              <Text style={ui.label}>{date}</Text>
            </View>}
          </View>
          <ButtonSurface accessibilityLabel={t.journal.cancel}
            onPress={close} disabled={locked} style={styles.iconButton}>
            <Icon name="close" color={theme.text} />
          </ButtonSurface>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={ui.sheetBody}>
          {children}
        </ScrollView>
        {footer && <View style={{ paddingHorizontal: 16, paddingTop: 8 }}>{footer}</View>}
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}
