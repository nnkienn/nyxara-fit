import { useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { Button,Notice,Screen } from "@/components/ui/primitives";
import { parseStringParam } from "@/components/navigation/route-param";
import { RouteUnavailable } from "@/components/navigation/route-unavailable";
import { NutritionSkeleton } from "../components/nutrition-summary";

import { useJournal,type Section } from "../hooks/use-journal";
import { SimpleOfflineJournal } from "../components/simple-offline-journal";
import { SimpleJournal } from "../components/simple-journal";
import { StandardJournal } from "../components/standard-journal";

// nnkienn: kiểm tra lối ghi nhanh từ URL trước khi mở nhật ký
export function JournalScreen() {
  const params = useLocalSearchParams();
  const capture = parseStringParam(params.capture, ["meal"]);
  const shortcut = parseStringParam(params.entry, ["meal", "water", "weight"]);
  if ((params.capture !== undefined && !capture) || (params.entry !== undefined && !shortcut) || (capture && shortcut)) {
    return <RouteUnavailable />;
  }
  return <Journal capture={!!capture} shortcut={shortcut} />;
}

// nnkienn: bảng dinh dưỡng trên Expo, ghi theo ngày hồ sơ và đọc lại số tổng từ API
function Journal({ capture, shortcut }: { capture: boolean; shortcut?: Section }) {

  const [dismissed, setDismissed] = useState<number>();
  const model = useJournal({ capture, shortcut });
  const {
    simple, top, loadError, t, load,
  } = model;

  if (simple === undefined) return <Screen>
    <View style={{ paddingTop: top }}>
      {loadError ? <><Notice text={loadError} alert /><Button title={t.retry} onPress={() => load()} /></> : <NutritionSkeleton />}
    </View>
  </Screen>;

  if (!simple) return <StandardJournal model={model} />;
  if (model.photoQuota || (model.queuedLimit && dismissed !== model.queuedLimit)) return <Screen>
    <Notice text={model.easy.billing.exhausted} large alert />
    <Button title={model.easy.back} large onPress={() => {
      model.setPhotoQuota(false);
      setDismissed(model.queuedLimit);
    }} />
  </Screen>;
  const waitingForReview = model.entries.some(entry => entry.data.kind === "review" || !!entry.warnings?.length);
  if (!model.review && (model.offline || model.pending || waitingForReview)) return <SimpleOfflineJournal model={model} />;
  return <SimpleJournal model={model} />;
}
