import { router } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import { View } from "react-native";
import { dishItem, mealItemNutrition, shiftCalendarDay, type Dish, type DishServing, type components } from "@nyxara-fit/shared";
import { Button, ButtonSurface, Notice, Screen } from "@/components/ui/primitives";
import { Text, TextInput } from "@/components/ui/typography";
import { type useJournal } from "../hooks/use-journal";
import { readCatalog, readOfflineDay, searchOfflineDishes, type QueueEntry } from "../services/offline-store";
import { JournalCamera } from "./journal-camera";

type Step = "actions" | "search" | "size" | "repeat" | "photo" | "review" | "confirm";
type Meal = components["schemas"]["Meal"];

// nnkienn: ghi bữa mất mạng với từng bước, hai nút thao tác lớn và số liệu giữ kín
export function SimpleOfflineJournal({ model }: { model: ReturnType<typeof useJournal> }) {
  const { t, locale, easy, copy, styles, profileId, today, entries, pending, busy, offline, draft, undoable,
    camera, openCamera, recognizePhoto, setCamera, previewDish, repeat, reviewPhoto, dialog, confirmQueued, queueEdit, setQueueEdit } = model;
  const [step, setStep] = useState<Step>("actions");
  const [action, setAction] = useState<Step>();
  const [catalog, setCatalog] = useState<Dish[]>();
  const [past, setPast] = useState<Meal[]>();
  const [q, setQuery] = useState("");
  const [selected, setSelected] = useState<Dish>();
  const [portion, setPortion] = useState<DishServing>();
  const [quantity, setQuantity] = useState("1");
  const [previous, setPrevious] = useState<Meal>();
  const [check, setCheck] = useState<string>();
  const [review, setReview] = useState<QueueEntry>();
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    void readCatalog().then(result => { if (active) setCatalog(result?.dishes ?? []); })
      .catch(() => { if (active) setError(true); });
    if (profileId && today) void readOfflineDay(profileId, shiftCalendarDay(today, -1)).then(result => {
      if (active) setPast(result?.meals ?? []);
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [profileId, today]);

  // nnkienn: dùng nhóm lựa chọn có chữ lớn và trạng thái đọc được
  function option(label: string, checked: boolean, choose: () => void, key = label) {
    return <ButtonSurface key={key} accessibilityRole="radio" accessibilityState={{ checked }} disabled={busy}
      onPress={choose} style={[styles.button, styles.large, styles.secondary, checked && styles.controlSelected]}>
      <Text style={styles.simpleBody}>{label}</Text>
    </ButtonSurface>;
  }

  const draftData = pending?.data;
  const reviews = entries.filter(entry => entry.data.kind === "review");
  const confirmations = entries.filter(entry => !!entry.warnings?.length);
  const actions = [["search", t.nutrition.search], ["repeat", t.nutrition.repeat], ["photo", copy.mealPhoto],
    ...(confirmations.length ? [["confirm", t.nutrition.confirmationNeeded] as const] : []),
    ...(reviews.length ? [["review", t.nutrition.photoReviews] as const] : [])] as const;
  const displayedMeal = draft ?? (draftData?.kind === "repeat" ? draftData.meal : undefined) ?? undoable;
  const count = Number(quantity.replace(",", "."));
  let title: string = easy.meal.choose;
  let content: ReactNode;
  let next: (() => void) | undefined;

  if (queueEdit) {
    title = t.nutrition.warnings.edit;
    content = <>
      <Text style={styles.simpleBody}>{queueEdit.name} · {copy.amount} {queueEdit.unit}</Text>
      <TextInput accessibilityLabel={copy.amount} value={queueEdit.amount}
        onChangeText={amount => setQueueEdit({ ...queueEdit, amount })}
        keyboardType="decimal-pad" style={[styles.input, styles.simpleInput]} maxLength={8} />
    </>;
    if (model.validQueuedAmount) next = model.saveQueuedAmount;
  } else if (draftData || draft) {
    title = easy.meal.confirm;
    content = <>
      {displayedMeal?.items.map((item, index) => <Text key={index} style={styles.simpleBody}>
        {item.food.name} · {item.food.recipe_id ? easy.recipes.title : mealItemNutrition(item, t, locale, true).source}
      </Text>) ?? (draftData?.kind === "meal" && <Text style={styles.simpleBody}>{draftData.name}</Text>)}
      {draftData && <Notice text={t.nutrition.temporary} large />}</>;
    next = draft ? () => model.finishMeal(draft, true) : model.savePending;
  } else if (model.message) {
    title = easy.meal.saved;
    content = <Text style={styles.simpleBody}>{displayedMeal?.items.map(item =>
      `${item.food.name} · ${item.food.recipe_id ? easy.recipes.title : mealItemNutrition(item, t, locale, true).source}`).join(", ") || model.message}</Text>;
  } else if (step === "search") {
    title = t.nutrition.search;
    const matches = catalog && q.trim() ? searchOfflineDishes(catalog, q) : [];
    content = <>
      <TextInput accessibilityLabel={t.nutrition.query} value={q}
        onChangeText={value => { setQuery(value); setSelected(undefined); setPortion(undefined); }}
        style={[styles.input, styles.simpleInput]} maxLength={120} />
      {catalog?.length === 0 && <Notice text={t.nutrition.catalogUnavailable} large />}
      {!!q.trim() && !!catalog?.length && !matches.length && <Notice text={t.nutrition.noDishes} large />}
      <View accessibilityRole="radiogroup" accessibilityLabel={t.nutrition.search} style={styles.row}>
        {matches.map(item => option(item.name_vi, selected?.id === item.id, () => { setSelected(item); setPortion(undefined); }, item.id))}
      </View>
    </>;
    if (selected) next = () => setStep("size");
  } else if (step === "size") {
    title = t.nutrition.size;
    content = <>
      <View accessibilityRole="radiogroup" accessibilityLabel={t.nutrition.size} style={styles.row}>
        {selected?.portions.map(part => option(`${part.unit} ${t.nutrition.sizes[part.size]}`, portion === part,
          () => setPortion(part), part.unit + part.size))}
      </View>
      <Text style={styles.simpleBody}>{copy.amount}</Text>
      <TextInput accessibilityLabel={copy.amount} value={quantity} onChangeText={setQuantity}
        keyboardType="decimal-pad" style={[styles.input, styles.simpleInput]} maxLength={8} />
    </>;
    if (selected && portion && count > 0 && count <= 100) next = () =>
      previewDish(dishItem(selected.id, portion, count), selected.name_vi, portion.item.calories);
  } else if (step === "repeat") {
    title = t.nutrition.repeat;
    content = <View accessibilityRole="radiogroup" accessibilityLabel={title} style={styles.row}>
      {past?.length === 0 && <Notice text={copy.mealsEmpty} large />}
      {past?.map(meal => option(meal.items.map(item => item.food.name).join(", "), previous?.id === meal.id, () => setPrevious(meal), meal.id))}
    </View>;
    if (previous) next = () => repeat(previous, today);
  } else if (step === "confirm") {
    title = t.nutrition.confirmationNeeded;
    content = <View accessibilityRole="radiogroup" accessibilityLabel={title} style={styles.row}>
      {confirmations.map(entry => {
        const data = entry.data;
        if (data.kind !== "meal" && data.kind !== "repeat") return null;
        const name = data.kind === "meal" ? data.name : data.meal.items.map(item => item.food.name).join(", ");
        return option(name, check === entry.id, () => setCheck(entry.id), entry.id);
      })}
    </View>;
    const entry = confirmations.find(item => item.id === check);
    if (entry && !offline) next = () => confirmQueued(entry);
  } else if (step === "review") {
    title = t.nutrition.photoReviews;
    content = <View accessibilityRole="radiogroup" accessibilityLabel={title} style={styles.row}>
      {reviews.map(entry => entry.data.kind === "review" &&
        option(entry.data.result.suggestions.map(item => item.name).join(", ") || copy.mealPhoto,
          review?.id === entry.id, () => setReview(entry), entry.id))}
    </View>;
    if (review) next = () => reviewPhoto(review);
  } else if (step === "photo") {
    title = copy.mealPhoto;
    content = <Text style={styles.simpleBody}>{copy.mealPhotoHint}</Text>;
    next = () => { void openCamera("meal"); };
  } else {
    content = <View accessibilityRole="radiogroup" accessibilityLabel={title} style={styles.row}>
      {actions.map(([value, label]) => option(label, action === value, () => setAction(value), value))}
    </View>;
    if (action) next = () => setStep(action);
  }

  // nnkienn: giữ ảnh đã xếp hàng và bỏ bản tạm chưa xác nhận khi quay lại
  function goBack() {
    if (queueEdit) setQueueEdit(undefined);
    else if (draft) void model.cancelSimpleDraft(draft);
    else if (pending) model.setPending(undefined);
    else if (model.message || step === "actions") router.dismissTo("/");
    else setStep(step === "size" ? "search" : "actions");
  }

  return <Screen><View style={styles.panel}>
    {dialog}
    <Text accessibilityRole="header" style={styles.title}>{title}</Text>
    {offline && <Notice text={t.offline} large />}
    {(model.error || error) && <Notice text={model.error || t.error} large alert />}
    {camera === "meal" ? <JournalCamera large onCapture={file => recognizePhoto("meal", file)}
      onClose={() => setCamera(undefined)} disabled={busy || model.syncing} /> : <>
      {content}
      {next && <Button title={queueEdit ? copy.save : draftData || draft ? copy.confirmMeal : t.coach.continue} large busy={busy} onPress={next} />}
      <Button title={easy.back} large variant="secondary" disabled={busy} onPress={goBack} />
    </>}
  </View></Screen>;
}
