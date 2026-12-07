import { useState } from "react";
import { View } from "react-native";
import { Text } from "@/components/ui/typography";
import type { ChangeOption } from "@nyxara-fit/shared";
import { useLanguage } from "@/components/localization/language";
import { Button, Notice, useFitStyles } from "@/components/ui/primitives";

// nnkienn: cho xem lại đúng ngày hoặc bài đã chọn trước khi lưu
export function ChangeOptions({ label, options, empty, busy, onConfirm, onCancel }: {
  label: string; options: ChangeOption[]; empty: string; busy: boolean;
  onConfirm: (value: string) => void; onCancel: () => void;
}) {
  const styles = useFitStyles();
  const { t } = useLanguage();
  const [selected, setSelected] = useState<ChangeOption>();
  return <View style={styles.row}>
    <Text accessibilityRole="header" style={styles.header}>{label}</Text>
    {selected ? <>
      <Text style={styles.body}>{selected.label}</Text>
      <Button title={t.planEdit.confirm} disabled={busy} onPress={() => onConfirm(selected.value)} />
      <Button title={t.back} variant="secondary" disabled={busy} onPress={() => setSelected(undefined)} />
    </> : <>
      {options.map(option => <Button key={option.value} title={option.label}
        disabled={busy} onPress={() => setSelected(option)} />)}
      {!options.length && <Notice text={empty} />}
      <Button title={t.security.cancel} variant="secondary" disabled={busy} onPress={onCancel} />
    </>}
  </View>;
}
