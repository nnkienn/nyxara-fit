import type { File } from "expo-file-system";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  apiData, mealItemNutrition, mealWarningText, photoRange, recognizedItem, weightInput, writeMeal,
  type DraftItem, type FitTheme, type MealItemDisplay, type components,
} from "@nyxara-fit/shared";
import { nativeApi, nativeApiForProfile, nativeError, storedSession } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { useThemeStyle } from "@/components/ui/appearance";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button, Notice, useFitStyles } from "@/components/ui/primitives";
import { Text, TextInput } from "@/components/ui/typography";
import { QuotaNotice } from "@/modules/home/components/home-settings";
import { OtherDish } from "@/modules/journal/components/dish-picker";
import { ManualMeal } from "@/modules/journal/components/manual-meal";
import { PhotoPortionControls } from "@/modules/journal/components/meal-entry-sheet";
import { sendMealPhoto } from "@/modules/journal/services/nutrition-sync";
import { deletePhoto } from "@/modules/journal/services/offline-store";

type Meal = components["schemas"]["Meal"];
type MealLog = components["schemas"]["MealLog"];
type LabelReading = components["schemas"]["LabelPhotoReading"];
type WeightReading = components["schemas"]["WeightPhotoReading"];
type WeighIn = components["schemas"]["WeighIn"];
type Choice = Parameters<typeof recognizedItem>[0] & { skipped?: boolean };

export type ChatPhotoKind = "meal" | "label" | "scale";

// nnkienn: 6e dữ liệu một thẻ ảnh đính ngay trong bong bóng chat Expo
export type ChatPhotoEntry = {
  id: string;
  kind: ChatPhotoKind;
  loading: boolean;
  day?: string;
  profileId?: string;
  mealLog?: MealLog;
  labelReading?: LabelReading;
  weightReading?: WeightReading;
  error?: string;
  limited?: boolean;
};

// nnkienn: 6e gửi ảnh đã nén/xoá EXIF từ JournalCamera lên đúng API Nhật ký rồi xoá tệp tạm
export async function analyzeMobileChatPhoto(kind: ChatPhotoKind, file: File): Promise<{
  day: string; profileId: string; mealLog?: MealLog; labelReading?: LabelReading; weightReading?: WeightReading;
}> {
  try {
    const session = await storedSession();
    if (!session) throw new Error("session");
    const profileId = session.profile_id;
    const api = nativeApiForProfile(profileId);
    const me = apiData(await api.GET("/profiles/me"));
    const day = me.today;
    if (kind === "meal") {
      const mealLog = apiData(await sendMealPhoto(profileId, file, { day }));
      return { day, profileId, mealLog };
    }
    const bytes = await file.bytes();
    if (kind === "label") {
      const labelReading = apiData(await api.POST("/foods/labels/photo", {
        headers: { "Content-Type": "image/webp" }, body: "", bodySerializer: () => bytes,
      }));
      return { day, profileId, labelReading };
    }
    const weightReading = apiData(await api.POST("/weight-logs/recognition/photo", {
      headers: { "Content-Type": "image/webp" }, body: "", bodySerializer: () => bytes,
    }));
    return { day, profileId, weightReading };
  } finally {
    deletePhoto(file);
  }
}

const createCardStyles = (theme: FitTheme) => StyleSheet.create({
  card: {
    alignSelf: "stretch", padding: 12, borderRadius: 14, gap: 10,
    backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border,
  },
  item: {
    paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.surfaceBorder, gap: 6,
  },
  row: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 6 },
});

// nnkienn: 6e thẻ xem trước và xác nhận ảnh ngay trong bong bóng chat Expo, dùng lại component Nhật ký
export function ChatPhotoCard({ entry }: { entry: ChatPhotoEntry }) {
  const { t, locale } = useLanguage();
  const styles = useFitStyles();
  const ui = useThemeStyle(createCardStyles);
  const [askConfirmation, dialog] = useConfirmDialog();
  const number = new Intl.NumberFormat(locale);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Meal>();
  const [savedMeal, setSavedMeal] = useState<Meal | undefined>(
    entry.mealLog?.status === "saved" ? entry.mealLog.meal ?? undefined : undefined,
  );
  const [dismissed, setDismissed] = useState(false);
  const [choices, setChoices] = useState<Choice[]>(() => (entry.mealLog?.suggestions ?? []).map(suggestion => {
    const size = suggestion.size ?? suggestion.default_size;
    const portion = suggestion.portions?.find(part => part.size === size && (!suggestion.unit || part.unit === suggestion.unit))
      ?? suggestion.portions?.find(part => part.size === size);
    const initial = suggestion.initial_amount ?? suggestion.photo?.selection?.quantity;
    return { suggestion, portion, id: suggestion.food_id ?? "", amount: initial != null ? String(initial) : "" };
  }));
  const [weightValue, setWeightValue] = useState(
    entry.weightReading?.weight_kg != null ? String(entry.weightReading.weight_kg) : "",
  );
  const [weightConfirm, setWeightConfirm] = useState<WeighIn>();
  const [savedWeight, setSavedWeight] = useState<number>();

  if (entry.loading) {
    return <View style={ui.card}><Text style={styles.muted}>{t.coach.photoReading}</Text></View>;
  }
  if (entry.limited) return <View style={ui.card}><QuotaNotice /></View>;
  if (entry.error) return <View style={ui.card}><Notice text={entry.error} alert /></View>;
  if (savedMeal) {
    return <View style={ui.card}>
      <Text style={styles.body}>{t.coach.photoSaved} ({number.format(savedMeal.calories)} {t.plan.calorieUnit})</Text>
    </View>;
  }
  if (savedWeight != null) {
    return <View style={ui.card}>
      <Text style={styles.body}>{t.coach.photoSaved} ({number.format(savedWeight)} {t.journal.kg})</Text>
    </View>;
  }
  if (dismissed) {
    return <View style={ui.card}><Text style={styles.muted}>{t.journal.cancel}.</Text></View>;
  }

  const day = entry.day ?? "";
  const api = entry.profileId ? nativeApiForProfile(entry.profileId) : nativeApi;
  const photoReviewId = entry.mealLog?.photo_review_id ?? undefined;

  // nnkienn: cập nhật lựa chọn cho từng món trên ảnh
  function changeChoice(index: number, patch: Partial<Choice>) {
    setChoices(current => current.map((item, pos) => pos === index ? { ...item, ...patch } : item));
  }

  // nnkienn: gọi /meals/log/photo/portion để backend tính lại cỡ và tùy chọn
  async function revisePhoto(index: number, selection: components["schemas"]["DishSelection"]) {
    const photo = choices[index]?.suggestion.photo;
    if (!photo || !photoReviewId || busy) return;
    setBusy(true);
    setError("");
    try {
      const suggestion = apiData(await api.POST("/meals/log/photo/portion", {
        body: { photo_review_id: photoReviewId, photo_item_id: photo.item_id, selection },
      }));
      changeChoice(index, { suggestion, picked: undefined, amount: String(selection.quantity) });
    } catch (failure) {
      setError(nativeError(failure, t));
    } finally {
      setBusy(false);
    }
  }

  // nnkienn: lập bản nháp bằng client_id cố định của thẻ ảnh và xác nhận cảnh báo 409
  async function previewItems(items: DraftItem[], names: readonly MealItemDisplay[]) {
    if (!day || busy) return;
    setBusy(true);
    setError("");
    try {
      const created = await writeMeal<Meal>(
        async confirm_unusual => apiData(await api.POST("/meals/drafts", {
          body: { day, items, client_id: entry.id, photo_review_id: photoReviewId, confirm_unusual },
        })),
        async warnings => await askConfirmation({
          title: t.nutrition.warnings.title,
          detail: mealWarningText(warnings, names, t, locale, false),
          cancelLabel: t.nutrition.warnings.edit,
          actionLabel: t.nutrition.warnings.save,
        }) === "confirmed",
      );
      if (created) setDraft(created);
    } catch (failure) {
      setError(nativeError(failure, t));
    } finally {
      setBusy(false);
    }
  }

  // nnkienn: xác nhận lưu bữa trên cùng mã bản nháp
  async function confirmDraft(target: Meal, accept: boolean) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (!accept) {
        apiData(await api.DELETE("/meals/{meal_id}", { params: { path: { meal_id: target.id } } }));
        setDraft(undefined);
        return;
      }
      const names = target.items.map(item => ({
        name: item.food.name, amount: item.amount, unit: t.journal.units[item.food.unit],
      }));
      const saved = await writeMeal<Meal>(
        async confirm_unusual => apiData(await api.PUT("/meals/{meal_id}/confirmation", {
          params: { path: { meal_id: target.id }, query: { confirm_unusual } },
        })),
        async warnings => await askConfirmation({
          title: t.nutrition.warnings.title,
          detail: mealWarningText(warnings, names, t, locale, false),
          cancelLabel: t.nutrition.warnings.edit,
          actionLabel: t.nutrition.warnings.save,
        }) === "confirmed",
      );
      if (!saved) {
        apiData(await api.DELETE("/meals/{meal_id}", { params: { path: { meal_id: target.id } } }));
        setDraft(undefined);
        return;
      }
      setDraft(undefined);
      setSavedMeal(saved);
    } catch (failure) {
      setError(nativeError(failure, t));
    } finally {
      setBusy(false);
    }
  }

  // nnkienn: lưu số cân đọc từ ảnh cân, hỏi xác nhận nếu lệch > 3 kg (409)
  async function saveWeight(confirmedPrevious?: WeighIn) {
    const kg = weightInput(weightValue);
    if (!day || kg == null || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await api.PUT("/weight-logs/{day}", {
        params: { path: { day } },
        body: { weight_kg: kg, confirmed_previous: confirmedPrevious },
      });
      if (response.response.status === 409 && response.error && typeof response.error === "object"
        && "code" in response.error && response.error.code === "weight_confirmation_required"
        && "previous" in response.error) {
        setWeightConfirm(response.error.previous as WeighIn);
        return;
      }
      const saved = apiData(response);
      setWeightConfirm(undefined);
      setSavedWeight(saved.weight_kg);
    } catch (failure) {
      setError(nativeError(failure, t));
    } finally {
      setBusy(false);
    }
  }

  if (draft) {
    return <View style={ui.card}>
      {dialog}
      {!!error && <Notice text={error} alert />}
      <Text style={styles.header}>{t.journal.preview} · {number.format(draft.calories)} {t.plan.calorieUnit}</Text>
      {draft.items.map((item, idx) => {
        const info = mealItemNutrition(item, t, locale);
        return <View key={idx} style={ui.item}>
          <View style={ui.row}>
            <Text style={styles.body}>{item.food.name}</Text>
            <Text style={styles.body}>{info.energy}</Text>
          </View>
          <Text style={styles.muted}>{number.format(item.amount)} {t.journal.units[item.food.unit]}{info.macros ? ` · ${info.macros}` : ""}</Text>
        </View>;
      })}
      <Button title={t.journal.confirmMeal} disabled={busy} onPress={() => void confirmDraft(draft, true)} />
      <Button title={t.journal.cancel} variant="secondary" disabled={busy} onPress={() => void confirmDraft(draft, false)} />
    </View>;
  }

  if (entry.kind === "meal" && entry.mealLog) {
    if (entry.mealLog.photo_scene && entry.mealLog.photo_scene !== "food") {
      return <View style={ui.card}><Text style={styles.body}>{t.nutrition.photo.scenes[entry.mealLog.photo_scene]}</Text></View>;
    }
    const kept = choices.filter(choice => !choice.skipped);
    const resolved = kept.map(choice => recognizedItem(choice, t.plan.gram));
    const ready = kept.length > 0 && resolved.every(entryItem => entryItem !== undefined);
    return <View style={ui.card}>
      {dialog}
      {!!error && <Notice text={error} alert />}
      {choices.map((choice, index) => {
        if (choice.skipped) return null;
        const { suggestion, amount, picked } = choice;
        const other = suggestion.item_kind === "unmatched"
          || (!suggestion.item_kind && !suggestion.recipe_id && !suggestion.dish_id && !suggestion.food_id);
        const range = photoRange(suggestion, t, locale);
        return <View key={index} style={index > 0 ? ui.item : { gap: 6 }}>
          <Text style={styles.header}>{picked?.display.name ?? suggestion.name}</Text>
          {range && <Text style={styles.muted}>{range}</Text>}
          {suggestion.photo && suggestion.dish_id && (
            <PhotoPortionControls item={suggestion} busy={busy} quantity={amount}
              onQuantityChange={next => changeChoice(index, { amount: next })}
              onRevise={selection => void revisePhoto(index, selection)} />
          )}
          {other && <View style={picked ? { display: "none" } : undefined}>
            <OtherDish name={suggestion.name} busy={busy} offline={false}
              photo={suggestion.photo && photoReviewId ? { photo_item_id: suggestion.photo.item_id, photo_review_id: photoReviewId } : undefined}
              onStart={() => changeChoice(index, { id: "" })}
              onPick={(item, display) => changeChoice(index, { picked: { item, display } })} />
          </View>}
          {other && <Button title={t.nutrition.skipDish} variant="secondary" disabled={busy}
            onPress={() => changeChoice(index, { skipped: true })} />}
        </View>;
      })}
      <Button title={t.journal.preview} disabled={busy || !ready} onPress={() => {
        const items = resolved.filter((x): x is NonNullable<typeof x> => !!x);
        void previewItems(items.map(x => x.item), items.map(x => x.display));
      }} />
    </View>;
  }

  if (entry.kind === "label" && entry.labelReading) {
    return <View style={ui.card}>
      {dialog}
      {!!error && <Notice text={error} alert />}
      <ManualMeal busy={busy} reading={entry.labelReading}
        onPreview={(items, names) => void previewItems(items, names)}
        onBack={() => setDismissed(true)} />
    </View>;
  }

  if (entry.kind === "scale") {
    const valid = weightInput(weightValue) != null;
    if (entry.weightReading?.weight_kg == null && !weightValue) {
      return <View style={ui.card}><Text style={styles.body}>{t.weightPhoto.invalid}</Text></View>;
    }
    return <View style={ui.card}>
      <Text style={styles.header}>{t.weightPhoto.review}</Text>
      {!!error && <Notice text={error} alert />}
      <TextInput accessibilityLabel={`${t.journal.weight} (${t.journal.kg})`} keyboardType="decimal-pad"
        value={weightValue} onChangeText={value => { setWeightValue(value); setWeightConfirm(undefined); }}
        editable={!busy} style={styles.input} />
      {weightConfirm && <Notice alert text={t.journal.weightConfirm
        .replace("{weight}", number.format(weightConfirm.weight_kg))
        .replace("{newWeight}", number.format(Number(weightInput(weightValue) ?? weightValue)))} />}
      <Button title={weightConfirm ? t.coach.confirmAction : t.journal.saveWeight}
        disabled={busy || !valid} onPress={() => void saveWeight(weightConfirm)} />
      <Button title={t.journal.cancel} variant="secondary" disabled={busy} onPress={() => setDismissed(true)} />
    </View>;
  }

  return null;
}
