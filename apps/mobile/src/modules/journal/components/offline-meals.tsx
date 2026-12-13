import { QuotaNotice } from "@/modules/home/components/home-settings";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { formatPlanDate, shiftCalendarDay, type components } from "@nyxara-fit/shared";
import { Button, Notice } from "@/components/ui/primitives";
import { Text, TextInput } from "@/components/ui/typography";
import { readOfflineDay } from "../services/offline-store";
import type { useJournal } from "../hooks/use-journal";

// nnkienn: hiện bữa chờ gửi, ảnh chờ xác nhận và bữa hôm qua đã tải
export function OfflineMeals({ model }: { model: ReturnType<typeof useJournal> }) {
  const { t, locale, styles, ui, offline, profileId, today, entries, number, syncing, busy, draft, pending,
    queueError, catalogError, reviewPhoto, discard, repeat, confirmQueued, queueEdit, setQueueEdit, saveQueuedAmount } = model;
  const [yesterday, setYesterday] = useState<components["schemas"]["Meal"][]>();
  const lastDay = today ? shiftCalendarDay(today, -1) : undefined;

  useEffect(() => {
    let active = true;
    if (offline && profileId && lastDay) {
      void readOfflineDay(profileId, lastDay).then(result => {
        if (active) setYesterday(result?.meals ?? []);
      }).catch(() => { if (active) setYesterday([]); });
    }
    return () => { active = false; };
  }, [offline, profileId, lastDay]);

  const photos = entries.filter(entry => entry.data.kind === "photo");
  const reviews = entries.filter(entry => entry.data.kind === "review");
  const meals = entries.filter(entry => entry.data.kind === "meal" || entry.data.kind === "repeat");
  if (!offline && !entries.length && !catalogError && !queueError) return null;
  const locked = busy || !!draft || !!pending || syncing;
  return <View style={[styles.panel, ui.card]}>
    {offline && <Notice text={t.offline} />}
    {(catalogError || queueError) && <Notice text={queueError ? t.error : t.nutrition.catalogUnavailable} alert />}
    {model.queuedLimit && <QuotaNotice />}
    {photos.length > 0 && <Text style={styles.body}>{t.nutrition.photoQueue} · {number.format(photos.length)}</Text>}
    {photos.map(entry => <View key={entry.id} style={ui.record}>
      <Text style={styles.body}>{t.journal.mealPhoto} · {number.format(photos.indexOf(entry) + 1)}</Text>
      <Button title={t.journal.cancel} disabled={locked} variant="secondary" onPress={() => model.discardEntry(entry)} />
    </View>)}
    {reviews.length > 0 && <Text style={styles.header}>{t.nutrition.photoReviews} · {number.format(reviews.length)}</Text>}
    {reviews.map(entry => entry.data.kind === "review" && <View key={entry.id} style={ui.record}>
      <Text style={styles.body}>{entry.data.result.suggestions.map(item => item.name).join(", ")}</Text>
      <Button title={t.journal.preview} disabled={locked} onPress={() => reviewPhoto(entry)} />
      <Button title={t.journal.cancel} disabled={locked} variant="secondary" onPress={() => model.discardEntry(entry)} />
    </View>)}
    {meals.length > 0 && <Text style={styles.header}>{t.nutrition.pending}</Text>}
    {meals.map(entry => {
      const data = entry.data;
      if (data.kind !== "meal" && data.kind !== "repeat") return null;
      const calories = data.kind === "meal" ? data.calories : data.meal.calories;
      const name = data.kind === "meal" ? data.name : data.meal.items.map(item => item.food.name).join(", ");
      return <View key={entry.id} style={ui.record}>
        <Text style={styles.body}>{name}</Text>
        {calories != null && <Text style={ui.calories}>{number.format(calories)} {t.plan.calorieUnit}</Text>}
        <Text style={styles.muted}>{t.nutrition.temporary}</Text>
        {!!entry.warnings?.length && <Notice text={t.nutrition.confirmationNeeded} />}
        {queueEdit?.id === entry.id ? <>
          <TextInput accessibilityLabel={t.journal.amount} style={styles.input} keyboardType="decimal-pad"
            maxLength={8} value={queueEdit.amount} editable={!locked}
            onChangeText={amount => setQueueEdit({ ...queueEdit, amount })} />
          <Button title={t.journal.save} disabled={locked || !model.validQueuedAmount} onPress={saveQueuedAmount} />
          <Button title={t.back} variant="secondary" disabled={locked} onPress={() => setQueueEdit(undefined)} />
        </> : !!entry.warnings?.length && <Button title={t.nutrition.confirmationNeeded}
          disabled={locked || offline} onPress={() => confirmQueued(entry)} />}
        {entry.blocked && <Notice text={t.error} alert />}
        <Button title={t.journal.cancel} disabled={locked} variant="secondary" onPress={() => model.discardEntry(entry)} />
      </View>;
    })}
    {entries.filter(entry => entry.data.kind === "expired" || entry.data.kind === "photoError").map(entry => <View key={entry.id} style={ui.row}>
      <Notice text={entry.data.kind === "expired" ? t.nutrition.photoExpired : t.journal.photoInvalid} alert />
      <Button title={t.journal.cancel} variant="secondary" disabled={locked} onPress={() => discard(entry)} />
    </View>)}
    {offline && yesterday && yesterday.length > 0 && lastDay && <>
      <Text style={styles.header}>{formatPlanDate(lastDay, locale)}</Text>
      {yesterday.map(meal => <View key={meal.id} style={ui.record}>
        <Text style={styles.body}>{meal.items.map(item => item.food.name).join(", ")}</Text>
        <Button title={t.nutrition.repeat} variant="secondary" disabled={locked} onPress={() => repeat(meal, today)} />
      </View>)}
    </>}
  </View>;
}
