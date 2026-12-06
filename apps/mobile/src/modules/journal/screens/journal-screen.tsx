import { randomUUID } from "expo-crypto";
import { useCameraPermissions } from "expo-camera";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Alert, View } from "react-native";
import { Text, TextInput } from "@/components/ui/typography";
import { apiData, FitApiError, formatPlanDate, type components } from "@nyxara-fit/shared";
import { nativeApi, nativeError } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { Button, Notice, Screen, styles } from "@/components/ui/primitives";
import { JournalCamera } from "../components/journal-camera";

type Meal = components["schemas"]["Meal"];
type Suggestion = components["schemas"]["MealSuggestion"];
type WeighIn = components["schemas"]["WeighIn"];
type FoodChoice = { suggestion: Suggestion; id: string; amount: string };

// nnkienn: chuyển dữ liệu ảnh của camera thành thân JPEG cho API sinh từ OpenAPI
function serializePhoto(body: unknown) {
  return Uint8Array.from(atob(String(body)), byte => byte.charCodeAt(0));
}

// nnkienn: nhật ký hôm nay trên Expo với số tổng và xác nhận từ API
export function JournalScreen() {
  const { t, locale } = useLanguage();
  const copy = t.journal;
  const [daily, setDaily] = useState<components["schemas"]["DailyMeals"]>();
  const [water, setWater] = useState<components["schemas"]["WaterDay"]>();
  const [weights, setWeights] = useState<WeighIn[]>();
  const [mealText, setMealText] = useState("");
  const [foods, setFoods] = useState<FoodChoice[]>();
  const [draft, setDraft] = useState<Meal>();
  const [camera, setCamera] = useState<"meal" | "weight">();
  const [permission, requestPermission] = useCameraPermissions();
  const [waterAmount, setWaterAmount] = useState("");
  const [weightAmount, setWeightAmount] = useState("");
  const [entry, setEntry] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const pendingWater = useRef<string>(undefined);
  const number = new Intl.NumberFormat(locale);

  // nnkienn: đọc tổng hôm nay theo múi giờ máy chủ và giữ nhật ký tách khỏi chế độ đơn giản
  const load = useCallback(async (signal?: AbortSignal) => {
    setLoadError("");
    try {
      const profile = apiData(await nativeApi.GET("/profiles/me", { signal }));
      if (signal?.aborted) return;
      if (profile.ui_mode === "simple") { router.replace("/"); return; }
      const data = await Promise.allSettled([
        nativeApi.GET("/meals/today", { signal }).then(apiData), nativeApi.GET("/water-logs", { signal }).then(apiData),
        nativeApi.GET("/weight-logs", { params: { query: { limit: 5 } }, signal }).then(apiData),
      ]);
      if (signal?.aborted) return;
      const [meals, logs, weighIns] = data;
      if (meals.status === "fulfilled") setDaily(meals.value);
      if (logs.status === "fulfilled") setWater(logs.value);
      if (weighIns.status === "fulfilled") setWeights(weighIns.value);
      const failure = data.find(result => result.status === "rejected");
      if (failure) throw failure.reason;
    } catch (failure) {
      if (signal?.aborted) return;
      if (failure instanceof FitApiError && failure.status === 401) router.replace("/");
      else setLoadError(nativeError(failure, t));
    } finally {
      if (!signal?.aborted) setEntry(true);
    }
  }, [t]);

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => { controller.abort(); setCamera(undefined); };
  }, [load]));

  // nnkienn: khóa thao tác ghi đang gửi để không tạo nhiều bản ghi từ thao tác bấm liên tiếp
  async function run(action: () => Promise<void>) {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try { await action(); }
    catch (failure) { setError(nativeError(failure, t)); }
    finally { writing.current = false; setBusy(false); }
  }

  // nnkienn: hiện tên món và lượng đã tìm được để người dùng kiểm tra
  function analyze() {
    void run(async () => {
      setFoods(undefined);
      const result = apiData(await nativeApi.POST("/meals/recognition", { body: { text: mealText.trim() } }));
      setFoods(result.map(suggestion => ({ suggestion, id: suggestion.food_id ?? "", amount: suggestion.amount_g?.toString() ?? "" })));
    });
  }

  // nnkienn: xin quyền camera sau khi người dùng chọn chụp món hoặc mặt cân
  async function openCamera(kind: "meal" | "weight") {
    setError("");
    try {
      const access = permission?.granted ? permission : await requestPermission();
      if (access.granted) setCamera(kind);
      else setError(copy.photoDenied);
    } catch {
      setError(copy.photoDenied);
    }
  }

  // nnkienn: mở bản xem trước hoặc điền số cân để người dùng tự kiểm tra và lưu
  function recognizePhoto(kind: "meal" | "weight", base64: string) {
    setCamera(undefined);
    const options = { headers: { "Content-Type": "image/jpeg" }, body: base64, bodySerializer: serializePhoto };
    void run(async () => {
      if (kind === "meal") {
        setFoods(undefined);
        const result = apiData(await nativeApi.POST("/meals/recognition/photo", options));
        setFoods(result.map(suggestion => ({ suggestion, id: suggestion.food_id ?? "", amount: suggestion.amount_g?.toString() ?? "" })));
      } else {
        const result = apiData(await nativeApi.POST("/weight-logs/recognition/photo", options));
        if (result.weight_kg == null) setError(copy.photoInvalid);
        else setWeightAmount(String(result.weight_kg));
      }
    });
  }

  // nnkienn: thay món hoặc khẩu phần trong mẫu hiện tại
  function changeFood(index: number, values: Partial<Pick<FoodChoice, "id" | "amount">>) {
    setFoods(current => current?.map((food, position) => position === index ? { ...food, ...values } : food));
  }

  // nnkienn: gửi món đã chọn lên backend để xem trước dinh dưỡng
  function preview() {
    if (!foods?.length || !daily) return;
    void run(async () => {
      setDraft(apiData(await nativeApi.POST("/meals/drafts", { body: {
        day: daily.day, items: foods.map(food => ({ source: "catalog" as const, food_id: food.id, amount: Number(food.amount.replace(",", ".")) })),
      } })));
    });
  }

  // nnkienn: xác nhận hoặc hủy bản nháp bằng cùng định danh đã cấp
  function finishMeal(meal: Meal, confirm: boolean) {
    const params = { path: { meal_id: meal.id } };
    void run(async () => {
      if (confirm) {
        apiData(await nativeApi.PUT("/meals/{meal_id}/confirmation", { params }));
        setMealText("");
        setFoods(undefined);
        setMessage(copy.mealSaved);
        await load();
      } else apiData(await nativeApi.DELETE("/meals/{meal_id}", { params }));
      setDraft(undefined);
    });
  }

  // nnkienn: thử lại với cùng UUID để mạng chập chờn không cộng trùng lần uống
  function saveWater() {
    if (!water) return;
    void run(async () => {
      const entry_id = pendingWater.current ??= randomUUID();
      apiData(await nativeApi.PUT("/water-logs/{entry_id}", {
        params: { path: { entry_id } }, body: { day: water.day, amount_ml: Number(waterAmount) },
      }));
      pendingWater.current = undefined;
      setWaterAmount("");
      setMessage(t.dashboard.waterSaved);
      await load();
    });
  }

  // nnkienn: yêu cầu xác nhận khi API phát hiện số cân mới khác mốc gần nhất
  function saveWeight(day: string, weight_kg: string, previous?: WeighIn) {
    const params = { path: { day } };
    void run(async () => {
      const result = await nativeApi.PUT("/weight-logs/{day}", { params, body: { weight_kg, confirmed_previous: previous } });
      if (result.response.status === 409 && result.error && "code" in result.error && result.error.code === "weight_confirmation_required") {
        const last = result.error.previous;
        Alert.alert(copy.weight, copy.weightConfirm.replace("{weight}", number.format(last.weight_kg))
          .replace("{newWeight}", number.format(Number(weight_kg))), [
          { text: copy.cancel, style: "cancel" }, { text: copy.save, onPress: () => saveWeight(day, weight_kg, last) },
        ]);
        return;
      }
      apiData(result);
      setWeightAmount("");
      setMessage(copy.weightSaved);
      await load();
    });
  }

  // nnkienn: xác nhận xóa rồi làm mới tổng và lịch sử từ máy chủ
  function confirmRemove(action: () => Promise<{ response: Response; error?: unknown }>) {
    Alert.alert(copy.remove, copy.confirmDelete, [
      { text: copy.cancel, style: "cancel" }, { text: copy.remove, style: "destructive", onPress: () => {
        void run(async () => { apiData(await action()); await load(); });
      } },
    ]);
  }

  const day = water?.day ?? daily?.day;
  return <Screen>
    <Text accessibilityRole="header" style={styles.title}>{copy.title}</Text>
    {day && <Text style={styles.muted}>{formatPlanDate(day, locale)}</Text>}
    {!entry && <Notice text={t.loading} />}
    {!!loadError && <><Notice text={loadError} alert /><Button title={t.retry} onPress={() => load()} disabled={busy} secondary /></>}
    {!!error && <Notice text={error} alert />}
    {!!message && <Notice text={message} />}
    {daily && <View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.header}>{copy.meals}</Text>
      <Text style={styles.body}>{copy.consumed} {number.format(daily.consumed_calories)} {t.plan.calorieUnit} · {copy.remaining} {number.format(daily.remaining_calories)} {t.plan.calorieUnit}</Text>
      {!draft && <>
        <Text style={styles.body}>{copy.mealInput}</Text>
        <TextInput accessibilityLabel={copy.mealInput} placeholder={copy.mealExample} multiline maxLength={800}
          value={mealText} onChangeText={setMealText} editable={!busy} style={styles.input} />
        <Button title={copy.analyze} disabled={busy || !mealText.trim()} onPress={analyze} />
        {camera === "meal" ? <JournalCamera onCapture={photo => recognizePhoto("meal", photo)} onClose={() => setCamera(undefined)} />
          : !camera && <><Text style={styles.muted}>{copy.photoHint}</Text>
            <Button title={copy.mealPhoto} onPress={() => openCamera("meal")} disabled={busy} secondary /></>}
        {foods?.map(({ suggestion, id, amount }, index) => <View key={index} style={[styles.row, styles.divider]}>
          <Text style={styles.header}>{suggestion.name}</Text>
          {!suggestion.food_id && suggestion.candidates?.map(candidate => <Button key={candidate.id}
            title={candidate.label.name + (id === candidate.id ? " ✓" : "")}
            onPress={() => changeFood(index, { id: candidate.id })} disabled={busy} secondary={id !== candidate.id} />)}
          {!suggestion.food_id && !suggestion.candidates?.length && <Text style={styles.muted}>{copy.noSuggestions}</Text>}
          <Text style={styles.body}>{copy.amount} ({t.plan.gram})</Text>
          <TextInput accessibilityLabel={copy.amount + " " + suggestion.name} keyboardType="decimal-pad" maxLength={8}
            value={amount} onChangeText={value => changeFood(index, { amount: value })} editable={!busy} style={styles.input} />
        </View>)}
        {foods?.length === 0 && <Text style={styles.muted}>{copy.noSuggestions}</Text>}
        {!!foods?.length && <Button title={copy.preview} disabled={busy || foods.some(food => {
          const amount = Number(food.amount.replace(",", "."));
          return !food.id || !Number.isFinite(amount) || amount <= 0 || amount > 3000;
        })} onPress={preview} secondary />}
      </>}
      {draft && <>
        <Text style={styles.header}>{copy.preview}</Text>
        {draft.items.map((item, index) => <Text key={index} style={styles.body}>{item.food.name} · {number.format(item.amount)} {t.plan.gram} · {number.format(item.calories)} {t.plan.calorieUnit}</Text>)}
        <Button title={copy.confirmMeal} disabled={busy} onPress={() => finishMeal(draft, true)} />
        <Button title={copy.cancel} disabled={busy} onPress={() => finishMeal(draft, false)} secondary />
      </>}
      {daily.meals.length === 0 && <Text style={styles.muted}>{copy.mealsEmpty}</Text>}
      {daily.meals.map(meal => <View key={meal.id} style={[styles.row, styles.divider]}>
        <Text style={styles.body}>{meal.items.map(item => item.food.name).join(", ")} · {number.format(meal.calories)} {t.plan.calorieUnit}</Text>
        <Button title={copy.remove} onPress={() => confirmRemove(() => nativeApi.DELETE("/meals/{meal_id}", {
          params: { path: { meal_id: meal.id } },
        }))} disabled={busy} secondary />
      </View>)}
    </View>}
    {water && <View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.header}>{t.dashboard.water}</Text>
      <Text style={styles.body}>{number.format(water.total_ml)} {t.dashboard.milliliter}</Text>
      <Text style={styles.body}>{t.dashboard.waterAmount}</Text>
      <TextInput accessibilityLabel={t.dashboard.waterAmount} keyboardType="number-pad" value={waterAmount}
        onChangeText={setWaterAmount} maxLength={4} editable={!busy} style={styles.input} />
      <Button title={t.dashboard.waterAdd} disabled={busy || !/^\d+$/.test(waterAmount) || Number(waterAmount) < 1 || Number(waterAmount) > 3000} onPress={saveWater} />
      {water.entries.map(entry => <View key={entry.id} style={[styles.row, styles.divider]}>
        <Text style={styles.body}>{number.format(entry.amount_ml)} {t.dashboard.milliliter} · {new Date(entry.created_at).toLocaleTimeString(locale, { timeStyle: "short" })}</Text>
        <Button title={copy.remove} onPress={() => confirmRemove(() => nativeApi.DELETE("/water-logs/{entry_id}", {
          params: { path: { entry_id: entry.id } },
        }))} disabled={busy} secondary />
      </View>)}
    </View>}
    {day && <View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.header}>{copy.weight}</Text>
      <Text style={styles.body}>{copy.weightValue}</Text>
      <TextInput accessibilityLabel={copy.weightValue} keyboardType="decimal-pad" value={weightAmount}
        onChangeText={setWeightAmount} maxLength={6} editable={!busy} style={styles.input} />
      {camera === "weight" ? <JournalCamera onCapture={photo => recognizePhoto("weight", photo)} onClose={() => setCamera(undefined)} />
        : !camera && <><Text style={styles.muted}>{copy.photoHint}</Text>
          <Button title={copy.weightPhoto} onPress={() => openCamera("weight")} disabled={busy} secondary /></>}
      <Button title={copy.saveWeight} disabled={busy || !/^\d{2,3}([.,]\d{1,2})?$/.test(weightAmount) ||
        Number(weightAmount.replace(",", ".")) < 30 || Number(weightAmount.replace(",", ".")) > 250}
        onPress={() => saveWeight(day, weightAmount.replace(",", "."))} />
      {weights?.length === 0 && <Text style={styles.muted}>{copy.weightEmpty}</Text>}
      {weights?.map(weight => <View key={weight.day} style={[styles.row, styles.divider]}>
        <Text style={styles.body}>{formatPlanDate(weight.day, locale)} · {number.format(weight.weight_kg)} {copy.kg}</Text>
        <Button title={copy.remove} onPress={() => confirmRemove(() => nativeApi.DELETE("/weight-logs/{day}", {
          params: { path: { day: weight.day } },
        }))} disabled={busy} secondary />
      </View>)}
    </View>}
  </Screen>;
}
