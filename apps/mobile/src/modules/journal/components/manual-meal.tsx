import { useEffect, useState } from "react";
import { View } from "react-native";
import type { DraftItem, MealItemDisplay } from "@nyxara-fit/shared";
import { useLanguage } from "@/components/localization/language";
import { Button, useFitStyles } from "@/components/ui/primitives";
import { Text, TextInput } from "@/components/ui/typography";

// nnkienn: nhập tay số trên nhãn khi ảnh không nhận diện được hoặc không tìm thấy món
export function ManualMeal({ busy, onPreview, suggestedName, inMeal }: {
  busy: boolean; onPreview: (items: DraftItem[], names: MealItemDisplay[]) => void; suggestedName?: string; inMeal?: boolean;
}) {
  const { t } = useLanguage();
  const styles = useFitStyles();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [reference, setReference] = useState("");
  const [quantity, setQuantity] = useState("1");
  useEffect(() => {
    if (suggestedName) {
      setName(suggestedName);
      setOpen(true);
    }
  }, [suggestedName]);
  const reference_kcal = Number(reference.replace(",", "."));
  const amount = Number(quantity.replace(",", "."));
  const valid = name.trim() && reference.trim() && reference_kcal >= 0 && reference_kcal <= 10_000 && amount > 0 && amount <= 3000;
  return <View style={styles.row}>
    <Button title={open ? t.journal.cancel : t.nutrition.manual} variant="secondary" disabled={busy} onPress={() => setOpen(!open)} />
    {open && <>
      <Text style={styles.body}>{t.nutrition.query}</Text>
      <TextInput accessibilityLabel={t.nutrition.query} value={name} onChangeText={setName} style={styles.input}
        maxLength={160} editable={!busy} />
      <Text style={styles.body}>{t.nutrition.referenceCalories}</Text>
      <TextInput accessibilityLabel={t.nutrition.referenceCalories} value={reference} onChangeText={setReference}
        keyboardType="decimal-pad" maxLength={8} style={styles.input} editable={!busy} />
      <Text style={styles.body}>{t.journal.amount} ({t.journal.units.serving})</Text>
      <TextInput accessibilityLabel={t.journal.amount} value={quantity} onChangeText={setQuantity}
        keyboardType="decimal-pad" maxLength={8} style={styles.input} editable={!busy} />
      <Button title={inMeal ? t.nutrition.addToMeal : t.journal.preview} disabled={busy || !valid} onPress={() => onPreview([{
        source: "manual", unit: "serving", name: name.trim(), reference_kcal, amount,
      }], [{ name: name.trim(), amount, unit: t.journal.units.serving }])} />
    </>}
  </View>;
}
