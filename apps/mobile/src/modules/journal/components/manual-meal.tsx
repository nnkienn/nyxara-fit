import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import type { components, DraftItem, MealItemDisplay } from "@nyxara-fit/shared";
import { useLanguage } from "@/components/localization/language";
import { Button, ButtonSurface, useFitStyles } from "@/components/ui/primitives";
import { Text, TextInput } from "@/components/ui/typography";

// nnkienn: nhập tay số trên nhãn khi ảnh không nhận diện được hoặc không tìm thấy món
export function ManualMeal({ busy, onPreview, suggestedName, inMeal, barcode, upc_e, reading, onBack }: {
  barcode?: string; upc_e?: boolean; reading?: components["schemas"]["LabelPhotoReading"]; onBack?: () => void;
  busy: boolean; onPreview: (items: DraftItem[], names: MealItemDisplay[]) => void; suggestedName?: string; inMeal?: boolean;
}) {
  const { t } = useLanguage();
  const styles = useFitStyles();
  const [open, setOpen] = useState(!!barcode || !!reading);
  const [name, setName] = useState(reading?.name ?? suggestedName ?? "");
  const copy = t.nutrition;
  const [unit, setUnit] = useState<Extract<DraftItem, { source: "manual" }>["unit"]>(reading?.unit ?? "serving");
  const [macros, setMacros] = useState({
    protein_g: String(reading?.protein_g ?? ""), fat_g: String(reading?.fat_g ?? ""), carb_g: String(reading?.carb_g ?? ""),
  });
  const [reference, setReference] = useState(String(reading?.reference_kcal ?? ""));
  const [quantity, setQuantity] = useState(reading ? "" : "1");
  useEffect(() => {
    if (suggestedName && !reading) {
      setName(suggestedName);
      setOpen(true);
    }
  }, [suggestedName, reading]);
  const reference_kcal = Number(reference.replace(",", "."));
  const amount = Number(quantity.replace(",", "."));
  // nnkienn: giữ ô trống khác với 0 g khi nhập nhãn
  const grams = (value: string) => value.trim() ? Number(value.replace(",", ".")) : null;
  const reference_macros = {
    protein_g: grams(macros.protein_g), fat_g: grams(macros.fat_g), carb_g: grams(macros.carb_g),
  };
  const valid = Object.values(reference_macros).every(value => value == null || (value >= 0 && value <= (unit === "g" ? 100 : 3000)))
    && name.trim() && reference.trim() && reference_kcal >= 0 && reference_kcal <= 10_000 && amount > 0 && amount <= 3000;
  return <View style={styles.row}>
    {!reading && <Button title={open ? t.journal.cancel : t.nutrition.manual} variant="secondary" disabled={busy} onPress={() => setOpen(!open)} />}
    {open && <>
      {barcode && <Text style={styles.muted}>{copy.barcode} · {barcode}</Text>}
      <Text style={styles.body}>{t.nutrition.query}</Text>
      <TextInput accessibilityLabel={t.nutrition.query} value={name} onChangeText={setName} style={styles.input}
        maxLength={160} editable={!busy} />
      <Text style={styles.body}>{copy.labelBasis}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={copy.labelBasis} style={fields.row}>
        {(["serving", "g", "ml"] as const).map(value => <ButtonSurface key={value} disabled={busy}
          accessibilityRole="radio" accessibilityState={{ checked: unit === value }}
          style={[styles.button, styles.secondary, fields.unit, unit === value && styles.controlSelected]}
          onPress={() => { if (value !== unit) { setUnit(value); setQuantity(!reading && value === "serving" ? "1" : ""); } }}>
          <Text style={styles.body}>{copy.labelUnits[value]}</Text>
        </ButtonSurface>)}
      </View>
      <View style={fields.row}>
        <View style={fields.value}>
          <Text style={styles.muted}>{copy.referenceCalories}</Text>
          <TextInput accessibilityLabel={copy.referenceCalories} value={reference} onChangeText={setReference}
            keyboardType="decimal-pad" maxLength={8} style={styles.input} editable={!busy} />
        </View>
        <View style={fields.value}>
          <Text style={styles.muted}>{copy.consumedAmount} ({t.journal.units[unit]})</Text>
          <TextInput accessibilityLabel={copy.consumedAmount} value={quantity} onChangeText={setQuantity}
            keyboardType="decimal-pad" maxLength={8} style={styles.input} editable={!busy} />
        </View>
      </View>
      <Text style={styles.muted}>{copy.optionalMacros}</Text>
      <View style={fields.row}>
        {([["protein_g", t.plan.protein], ["fat_g", t.plan.fat], ["carb_g", t.plan.carbs]] as const).map(([key, label]) =>
          <View key={key} style={fields.value}>
            <Text style={styles.muted}>{label} ({t.plan.gram})</Text>
            <TextInput accessibilityLabel={label} value={macros[key]} onChangeText={value => setMacros({ ...macros, [key]: value })}
              keyboardType="decimal-pad" maxLength={8} style={styles.input} editable={!busy} />
          </View>)}
      </View>
      <View style={fields.row}>
        {reading && onBack && <Button title={t.back} variant="secondary" disabled={busy} onPress={onBack} style={fields.unit} />}
        <Button title={inMeal ? t.nutrition.addToMeal : t.journal.preview} style={fields.unit} disabled={busy || !valid} onPress={() => onPreview([{
          source: "manual", unit, barcode, upc_e, name: name.trim(), reference_kcal, reference_macros, amount,
        }], [{ name: name.trim(), amount, unit: t.journal.units[unit] }])} />
      </View>
    </>}
  </View>;
}

// nnkienn: gom ô số theo hàng, giữ chỗ cho nhãn dài khi tăng cỡ chữ
const fields = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "flex-end" },
  value: { flexBasis: 76, flexGrow: 1, gap: 4 },
  unit: { flexGrow: 1, paddingHorizontal: 8 },
});
