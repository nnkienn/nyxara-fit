import { randomUUID } from "expo-crypto";
import { impactAsync, ImpactFeedbackStyle } from "expo-haptics";
import { useCameraPermissions } from "expo-camera";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { Alert, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, TextInput } from "@/components/ui/typography";
import { apiData, FitApiError, formatPlanDate, shiftCalendarDay, waterProgressData, type components } from "@nyxara-fit/shared";
import { nativeApi, nativeError } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { ButtonSurface, Button, Icon, Notice, Rise, Screen, useFitStyles } from "@/components/ui/primitives";
import { FitTabBar } from "@/components/navigation/fit-tab-bar";
import { useFitAppearance } from "@/components/ui/appearance";
import { JournalCamera } from "../components/journal-camera";
import { NutritionMeter, NutritionSkeleton, NutritionSummary, useNutritionStyles } from "../components/nutrition-summary";

type Meal = components["schemas"]["Meal"];
type Suggestion = components["schemas"]["MealSuggestion"];
type MealLog = components["schemas"]["MealLog"];
type WeighIn = components["schemas"]["WeighIn"];
type FoodChoice = { suggestion: Suggestion; id: string; amount: string };
type MealDay = components["schemas"]["DailyMeals" | "MealHistoryDay"];
type Section = "meal" | "water" | "weight";

// nnkienn: chuyển dữ liệu ảnh của camera thành thân JPEG cho API sinh từ OpenAPI
function serializePhoto(body: unknown) {
  return Uint8Array.from(atob(String(body)), byte => byte.charCodeAt(0));
}

// nnkienn: biểu mẫu ghi nhật ký mở từ đáy và cuộn được khi bàn phím hiện
function JournalSheet({ title, close, locked, children }: {
  title: string; close: () => void; locked: boolean; children: ReactNode;
}) {
  const ui = useNutritionStyles();
  const styles = useFitStyles();
  const { t } = useLanguage();
  const { bottom } = useSafeAreaInsets();
  return <Modal transparent animationType="slide" onRequestClose={() => { if (!locked) close(); }}>
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={ui.scrim}>
      <Pressable style={ui.scrimTap} onPress={close} disabled={locked} accessible={false} />
      <View style={[ui.sheet, { paddingBottom: Math.max(12, bottom) }]} accessibilityViewIsModal>
        <View style={ui.sheetHeading}>
          <Text accessibilityRole="header" style={[styles.header, { flex: 1 }]}>{title}</Text>
          <ButtonSurface accessibilityLabel={t.journal.cancel}
            onPress={close} disabled={locked} style={styles.iconButton}>
            <Text style={ui.dateArrowText}>×</Text>
          </ButtonSurface>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={ui.sheetBody}>
          {children}
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

// nnkienn: bảng dinh dưỡng trên Expo, ghi theo ngày hồ sơ và đọc lại số tổng từ API
export function JournalScreen() {
  const styles = useFitStyles();
  const ui = useNutritionStyles();
  const { theme } = useFitAppearance();
  const { t, locale, easy } = useLanguage();
  const { capture, entry: shortcut } = useLocalSearchParams<{ capture?: string; entry?: string }>();
  const copy = t.journal;
  const [today, setToday] = useState<string>();
  const [pastDay, setPastDay] = useState<string>();
  const [meals, setMeals] = useState<MealDay>();
  const [water, setWater] = useState<components["schemas"]["WaterDay"]>();
  const [weights, setWeights] = useState<WeighIn[]>();
  const [mealText, setMealText] = useState("");
  const [foods, setFoods] = useState<FoodChoice[]>();
  const [draft, setDraft] = useState<Meal>();
  const [camera, setCamera] = useState<"meal" | "weight">();
  const [section, setSection] = useState<"meal" | "water">("meal");
  const [composer, setComposer] = useState<Section>();
  const [openMeal, setOpenMeal] = useState<string>();
  const [weightHistory, setWeightHistory] = useState(false);
  const [editingMeal, setEditingMeal] = useState<{ id: string; amounts: string[] }>();
  const [editingWater, setEditingWater] = useState<string>();
  const [mealLimit, setMealLimit] = useState(10);
  const [waterLimit, setWaterLimit] = useState(10);
  const [permission, requestPermission] = useCameraPermissions();
  const [waterAmount, setWaterAmount] = useState("");
  const [weightAmount, setWeightAmount] = useState("");
  const [weightConfirmation, setWeightConfirmation] = useState<WeighIn>();
  const [entry, setEntry] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState("");
  const [undoable, setUndoable] = useState<Meal>();
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const writing = useRef(false);
  const pendingWater = useRef(new Map<string, string>());
  const number = new Intl.NumberFormat(locale);
  const time = new Intl.DateTimeFormat(locale, { timeStyle: "short" });
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
  const day = pastDay ?? today;

  // nnkienn: đọc tổng hôm nay theo múi giờ máy chủ và giữ nhật ký tách khỏi chế độ đơn giản
  const load = useCallback(async (signal?: AbortSignal) => {
    setLoadError("");
    try {
      const profile = apiData(await nativeApi.GET("/profiles/me", { signal }));
      if (signal?.aborted) return;
      if (profile.ui_mode === "simple") { router.replace("/"); return; }
      const mealsRequest = pastDay
        ? nativeApi.GET("/meals", { params: { query: { day: pastDay, limit: mealLimit } }, signal }).then(apiData)
        : nativeApi.GET("/meals/today", { params: { query: { limit: mealLimit } }, signal }).then(apiData);
      const data = await Promise.allSettled([mealsRequest,
        nativeApi.GET("/water-logs", { params: { query: { day: pastDay, limit: waterLimit } }, signal })
          .then(result => waterProgressData(result, t.dashboard.waterProgressError)),
        nativeApi.GET("/weight-logs", { params: { query: { through: pastDay, limit: 10 } }, signal }).then(apiData),
      ] as const);
      if (signal?.aborted) return;
      const [mealResult, logs, weighIns] = data;
      if (mealResult.status === "fulfilled") {
        setMeals(mealResult.value);
        if (!pastDay) setToday(mealResult.value.day);
      }
      if (logs.status === "fulfilled") {
        setWater(logs.value);
        if (!pastDay && mealResult.status === "rejected") setToday(logs.value.day);
      }
      if (weighIns.status === "fulfilled") setWeights(weighIns.value);
      const failure = data.find(result => result.status === "rejected");
      if (failure) throw failure.reason;
    } catch (failure) {
      if (signal?.aborted) return;
      if (failure instanceof FitApiError && failure.status === 401) router.replace("/");
      else setLoadError(failure instanceof TypeError && failure.message === "Network request failed" ? t.offline : nativeError(failure, t));
    } finally {
      if (!signal?.aborted) setEntry(true);
    }
  }, [mealLimit, pastDay, t, waterLimit]);

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => { controller.abort(); setCamera(undefined); };
  }, [load]));

  // nnkienn: tải lại nhật ký hiện tại, giữ nguyên bản nháp và ngày đang chọn
  async function refreshDay() {
    if (refreshing || busy) return;
    setRefreshing(true);
    try { await load(); } finally { setRefreshing(false); }
  }

  // nnkienn: đóng biểu mẫu bên ngoài, bằng nút đóng hoặc nút Back Android
  function closeComposer() {
    if (busy || draft) return;
    setCamera(undefined);
    setError("");
    setComposer(undefined);
    setEditingWater(undefined);
    setWeightConfirmation(undefined);
  }

  // nnkienn: đổi ngày lịch mà không để dữ liệu hoặc bản nháp nhảy sang ngày khác
  function selectDay(value: string) {
    if (writing.current || refreshing || draft || value === day || !today || value > today) return;
    setPastDay(value === today ? undefined : value);
    setEntry(false);
    setMeals(undefined);
    setWater(undefined);
    setWeights(undefined);
    setMealLimit(10);
    setWaterLimit(10);
    setCamera(undefined);
    setComposer(undefined);
    setFoods(undefined);
    setMealText("");
    setWeightAmount("");
    setWeightConfirmation(undefined);
    setWeightHistory(false);
    setWaterAmount("");
    setEditingMeal(undefined);
    setEditingWater(undefined);
    setError("");
    setMessage("");
  }

  // nnkienn: khóa thao tác ghi đang gửi để không tạo nhiều bản ghi từ thao tác bấm liên tiếp
  async function run(action: () => Promise<void>) {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    setUndoable(undefined);
    try { await action(); }
    catch (failure) { setError(nativeError(failure, t)); }
    finally { writing.current = false; setBusy(false); }
  }

  // nnkienn: bữa backend đã tự lưu thì đóng biểu mẫu, báo calo còn lại và cho hoàn tác; còn lại hiện món để chọn
  async function applyLog(result: MealLog) {
    if (result.status !== "saved" || !result.meal) {
      setFoods(result.suggestions.map(suggestion => ({ suggestion, id: suggestion.food_id ?? "", amount: suggestion.amount_g?.toString() ?? "" })));
      return;
    }
    void impactAsync(ImpactFeedbackStyle.Light);
    setMealText("");
    setFoods(undefined);
    setComposer(undefined);
    setUndoable(result.meal);
    setMessage(!pastDay && result.remaining_calories != null
      ? copy.mealLogged.replace("{calories}", number.format(result.meal.calories))
        .replace("{remaining}", number.format(result.remaining_calories))
      : copy.mealSaved);
    await load();
  }

  // nnkienn: gửi nguyên câu cho backend tách món, quy gram và tự lưu khi chắc chắn
  function analyze() {
    void run(async () => {
      setFoods(undefined);
      await applyLog(apiData(await nativeApi.POST("/meals/log", { body: { text: mealText.trim(), day } })));
    });
  }

  // nnkienn: hoàn tác bữa vừa tự lưu bằng API xóa có sẵn
  function undo(meal: Meal) {
    void run(async () => {
      apiData(await nativeApi.DELETE("/meals/{meal_id}", { params: { path: { meal_id: meal.id } } }));
      setMessage(copy.mealUndone);
      await load();
    });
  }

  // nnkienn: xin quyền camera sau khi người dùng chọn chụp món hoặc mặt cân
  async function openCamera(kind: "meal" | "weight") {
    setError("");
    try {
      const access = permission?.granted ? permission : await requestPermission();
      if (access.granted) setCamera(kind);
      else {
        setError(copy.photoDenied);
        if (!access.canAskAgain) Alert.alert(copy.photoDenied, undefined, [
          { text: copy.cancel, style: "cancel" },
          { text: easy.settings, onPress: () => { void Linking.openSettings().catch(() => setError(copy.photoDenied)); } },
        ]);
      }
    } catch {
      setError(copy.photoDenied);
    }
  }

  // nnkienn: mở camera món từ Tổng quan và giải thích trước khi xin quyền
  const openMealShortcut = useEffectEvent(() => {
    setSection("meal");
    setComposer("meal");
    router.setParams({ capture: undefined });
    if (permission?.granted) void openCamera("meal");
    else Alert.alert(copy.mealPhoto, copy.mealPhotoHint, [
      { text: copy.cancel, style: "cancel" },
      { text: copy.takePhoto, onPress: () => { void openCamera("meal"); } },
    ]);
  });

  useEffect(() => {
    if (capture === "meal" && meals && permission && !busy && !draft) openMealShortcut();
  }, [capture, meals, permission, busy, draft]);

  // nnkienn: mở đúng biểu mẫu khi chọn từ bảng ghi nhanh, kể cả khi đang đứng ở Dinh dưỡng
  useEffect(() => {
    if (shortcut !== "meal" && shortcut !== "water" && shortcut !== "weight") return;
    setSection(shortcut === "water" ? "water" : "meal");
    setComposer(shortcut);
    router.setParams({ entry: undefined });
  }, [shortcut]);

  // nnkienn: mở bản xem trước hoặc điền số cân để người dùng tự kiểm tra và lưu
  function recognizePhoto(kind: "meal" | "weight", base64: string) {
    setCamera(undefined);
    const options = { headers: { "Content-Type": "image/jpeg" }, body: base64, bodySerializer: serializePhoto };
    void run(async () => {
      if (kind === "meal") {
        setFoods(undefined);
        await applyLog(apiData(await nativeApi.POST("/meals/log/photo", { ...options, params: { query: { day } } })));
      } else {
        const result = apiData(await nativeApi.POST("/weight-logs/recognition/photo", options));
        if (result.weight_kg == null) setError(copy.photoInvalid);
        else {
          setWeightAmount(String(result.weight_kg));
          setWeightConfirmation(undefined);
        }
      }
    });
  }

  // nnkienn: thay món hoặc khẩu phần trong mẫu hiện tại
  function changeFood(index: number, values: Partial<Pick<FoodChoice, "id" | "amount">>) {
    setFoods(current => current?.map((food, position) => position === index ? { ...food, ...values } : food));
  }

  // nnkienn: gửi món đã chọn lên backend để xem trước dinh dưỡng
  function preview() {
    if (!foods?.length || !day) return;
    void run(async () => {
      setDraft(apiData(await nativeApi.POST("/meals/drafts", { body: {
        day, items: foods.map(food => ({ source: "catalog" as const, food_id: food.id, amount: Number(food.amount.replace(",", ".")),
          quantity: food.suggestion.quantity ?? undefined, unit: food.suggestion.unit ?? undefined })),
      } })));
    });
  }

  // nnkienn: xác nhận hoặc hủy bản nháp bằng cùng định danh đã cấp
  function finishMeal(meal: Meal, confirm: boolean) {
    const params = { path: { meal_id: meal.id } };
    void run(async () => {
      if (confirm) {
        apiData(await nativeApi.PUT("/meals/{meal_id}/confirmation", { params }));
        void impactAsync(ImpactFeedbackStyle.Light);
        setMealText("");
        setFoods(undefined);
        setComposer(undefined);
        setMessage(copy.mealSaved);
        await load();
      } else apiData(await nativeApi.DELETE("/meals/{meal_id}", { params }));
      setDraft(undefined);
    });
  }

  // nnkienn: thử lại với cùng UUID để mạng chập chờn không cộng trùng lần uống
  function saveWater(amount: number) {
    if (!water) return;
    void run(async () => {
      const entry_id = editingWater ?? pendingWater.current.get(water.day) ?? randomUUID();
      if (!editingWater) pendingWater.current.set(water.day, entry_id);
      apiData(await nativeApi.PUT("/water-logs/{entry_id}", {
        params: { path: { entry_id } }, body: { day: water.day, amount_ml: amount },
      }));
      if (!editingWater) pendingWater.current.delete(water.day);
      void impactAsync(ImpactFeedbackStyle.Light);
      setEditingWater(undefined);
      setWaterAmount("");
      setComposer(undefined);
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
        setWeightConfirmation(result.error.previous);
        return;
      }
      apiData(result);
      setWeightAmount("");
      setWeightConfirmation(undefined);
      setComposer(undefined);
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

  // nnkienn: sửa khẩu phần bằng API, cập nhật tổng từ phản hồi ngày
  function savePortions() {
    if (!editingMeal) return;
    const { id, amounts } = editingMeal;
    void run(async () => {
      apiData(await nativeApi.PUT("/meals/{meal_id}/portions", {
        params: { path: { meal_id: id } }, body: { amounts: amounts.map(amount => Number(amount.replace(",", "."))) },
      }));
      setEditingMeal(undefined);
      await load();
    });
  }

  const sections = [["meal", copy.meals], ["water", t.dashboard.water]] as const;
  const latest = weights?.[0];
  return <View style={{ flex: 1, backgroundColor: theme.background }}><Screen style={ui.screen} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refreshDay} tintColor={theme.primary} colors={[theme.primary]} />}>
    {day && today && <Rise><View style={ui.dayStrip}>
      <ButtonSurface accessibilityLabel={copy.previousDay} disabled={busy || refreshing || !!draft}
        onPress={() => selectDay(shiftCalendarDay(day, -1))} style={ui.dayArrow}>
        <Icon name="back" size={18} color={theme.primaryStrong} />
      </ButtonSurface>
      {Array.from({ length: 7 }, (_, offset) => shiftCalendarDay(day <= shiftCalendarDay(today, -7) ? shiftCalendarDay(day, 3) : today, offset - 6)).map(value => {
        const selected = value === day;
        return <ButtonSurface key={value} accessibilityLabel={formatPlanDate(value, locale)} accessibilityState={{ selected }}
          disabled={busy || refreshing || !!draft} onPress={() => selectDay(value)}
          style={[ui.dayItem, selected && ui.dayItemActive]} pressedStyle={selected ? ui.dayItemActive : undefined}>
          <Text style={[ui.dayWeek, selected && ui.dayTextActive]}>{weekday.format(new Date(value + "T00:00:00Z"))}</Text>
          <Text style={[ui.dayNumber, selected && ui.dayTextActive]}>{value.slice(8)}</Text>
        </ButtonSurface>;
      })}
      <ButtonSurface accessibilityLabel={copy.nextDay} disabled={busy || refreshing || !!draft || day === today}
        onPress={() => selectDay(shiftCalendarDay(day, 1))} style={ui.dayArrow}>
        <Icon name="back" size={18} color={theme.primaryStrong} style={{ transform: [{ scaleX: -1 }] }} />
      </ButtonSurface>
    </View></Rise>}
    {draft && <Notice text={copy.discardMeal} />}
    {!entry && !meals && <NutritionSkeleton />}
    {!!loadError && <><Notice text={loadError} alert /><Button title={t.retry} onPress={() => load()} disabled={busy} variant="secondary" /></>}
    {meals && <Rise delay={60}><NutritionSummary meals={meals} /></Rise>}
    {day && <View style={ui.sections} accessibilityRole="tablist">
      {sections.map(([key, label]) => <ButtonSurface key={key} accessibilityRole="tab" accessibilityState={{ selected: key === section }}
        onPress={() => { setCamera(undefined); setSection(key); }} style={[ui.section, key === section && ui.sectionActive]} pressedStyle={ui.sectionActive}>
        <Text style={[ui.sectionText, key === section && ui.activeSectionText]}>{label}
          {key === "water" && water && ` · ${number.format(water.total_ml)} ${t.dashboard.milliliter}`}
        </Text>
      </ButtonSurface>)}
    </View>}
    {busy && <Notice text={copy.working} />}
    {!!error && <Notice text={error} alert />}
    {!!message && <Notice text={message} />}
    {undoable && <Button title={copy.undo} variant="secondary" disabled={busy} onPress={() => undo(undoable)} />}
    {day && section === "meal" && <View style={[styles.panel, ui.card]}>
      <View style={ui.row}>
        <Text accessibilityRole="header" style={styles.header}>{copy.meals}</Text>
        {meals && <Text style={ui.label}>{copy.savedMeals} · {number.format(meals.total)}</Text>}
      </View>
      <Button title={copy.logMeal} disabled={busy || refreshing || !!draft}
        onPress={() => { setError(""); setCamera(undefined); setComposer("meal"); }} />
      {composer === "meal" && <JournalSheet title={copy.logMeal} locked={busy || !!draft} close={closeComposer}>
      {!draft && <>
        {camera === "meal" ? <JournalCamera onCapture={photo => recognizePhoto("meal", photo)} onClose={() => setCamera(undefined)} />
          : <><Text style={styles.muted}>{copy.mealPhotoHint}</Text>
            <Button title={copy.mealPhoto} onPress={() => openCamera("meal")} disabled={busy} variant="secondary" /></>}
        <Text style={styles.body}>{copy.mealInput}</Text>
        <TextInput accessibilityLabel={copy.mealInput} placeholder={copy.mealExample} placeholderTextColor={theme.muted} multiline maxLength={800}
          value={mealText} onChangeText={setMealText} editable={!busy} style={[styles.input, ui.mealText]} />
        <Button title={copy.analyze} disabled={busy || !mealText.trim()} onPress={analyze} />
        {foods?.map(({ suggestion, id, amount }, index) => <View key={index} style={ui.record}>
          <Text style={styles.header}>{suggestion.name}</Text>
          {!suggestion.food_id && suggestion.candidates?.map(candidate => <ButtonSurface key={candidate.id}
            accessibilityState={{ selected: id === candidate.id }} disabled={busy}
            onPress={() => changeFood(index, { id: candidate.id })} style={[ui.rowAction, id === candidate.id && styles.controlSelected]}>
            <Text style={[ui.sectionText, id === candidate.id && ui.activeSectionText]}>{candidate.label.name}</Text>
          </ButtonSurface>)}
          {!suggestion.food_id && !suggestion.candidates?.length && <Text style={styles.muted}>{copy.noSuggestions}</Text>}
          {!!suggestion.portion_text && <Text style={styles.muted}>{suggestion.portion_text}</Text>}
          <Text style={styles.body}>{copy.amount} ({t.plan.gram})</Text>
          <TextInput accessibilityLabel={copy.amount + " " + suggestion.name} keyboardType="decimal-pad" maxLength={8}
            value={amount} onChangeText={value => changeFood(index, { amount: value })} editable={!busy} style={styles.input} />
        </View>)}
        {foods?.length === 0 && <Text style={styles.muted}>{copy.noSuggestions}</Text>}
        {!!foods?.length && <Button title={copy.preview} disabled={busy || foods.some(food => {
          const amount = Number(food.amount.replace(",", "."));
          return !food.id || !Number.isFinite(amount) || amount <= 0 || amount > 3000;
        })} onPress={preview} variant="secondary" />}
      </>}
      {draft && <View style={ui.form}>
        <Text accessibilityRole="header" style={styles.header}>{copy.preview}</Text>
        {draft.items.map((item, index) => <View key={index} style={ui.row}>
          <Text style={styles.body}>{item.food.name} · {number.format(item.amount)} {copy.units[item.food.unit]}</Text>
          <Text style={ui.calories}>{number.format(item.calories)} {t.plan.calorieUnit}</Text>
        </View>)}
        <Text style={ui.calories}>{number.format(draft.calories)} {t.plan.calorieUnit}</Text>
        <Button title={copy.confirmMeal} disabled={busy} onPress={() => finishMeal(draft, true)} />
        <Button title={copy.cancel} disabled={busy} onPress={() => finishMeal(draft, false)} variant="secondary" />
      </View>}
      {!!error && <Notice text={error} alert />}
      {busy && <Notice text={copy.working} />}
      </JournalSheet>}
      {meals?.meals.length === 0 && <View style={ui.empty}><Text style={styles.muted}>{copy.mealsEmpty}</Text></View>}
      {meals?.meals.map((meal, index) => <Rise key={meal.id} delay={100 + index * 40} style={ui.record}>
        <ButtonSurface accessibilityState={{ expanded: openMeal === meal.id }} disabled={busy}
          accessibilityLabel={`${meal.items.map(item => item.food.name).join(", ")}, ${number.format(meal.calories)} ${t.plan.calorieUnit}`}
          onPress={() => setOpenMeal(current => current === meal.id ? undefined : meal.id)} style={ui.mealRow}>
          <View style={[ui.mealIcon, { backgroundColor: theme.energy + "24" }]}><Icon name="plate" color={theme.energy} /></View>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={ui.mealName} numberOfLines={2}>{meal.items.map(item => item.food.name).join(", ")}</Text>
            <Text style={ui.label}>{time.format(new Date(meal.created_at))}{meal.items.length === 1 &&
              ` · ${number.format(meal.items[0].amount)} ${copy.units[meal.items[0].food.unit]}`}</Text>
            <View style={ui.chips}>
              {([["protein_g", theme.protein, t.plan.protein], ["carb_g", theme.carbs, copy.carbsShort], ["fat_g", theme.fat, copy.fatShort]] as const)
                .map(([key, color, label]) => meal.macros?.[key] == null ? null
                  : <Text key={key} style={[ui.chip, { backgroundColor: color + "2b" }]}>{label} {number.format(meal.macros[key])} {t.plan.gram}</Text>)}
            </View>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={ui.mealKcal}>{number.format(meal.calories)}</Text>
            <Text style={ui.label}>{t.plan.calorieUnit}</Text>
          </View>
        </ButtonSurface>
        {editingMeal?.id === meal.id ? <View style={ui.form}>
          {meal.items.map((item, index) => <View key={index} style={styles.row}>
            <Text style={styles.body}>{item.food.name} ({copy.units[item.food.unit]})</Text>
            <TextInput accessibilityLabel={`${copy.amount} ${item.food.name}`} value={editingMeal.amounts[index]}
              keyboardType="decimal-pad" maxLength={8} editable={!busy} style={styles.input} onChangeText={amount => {
                setEditingMeal(current => current && { ...current, amounts: current.amounts.map((value, position) => position === index ? amount : value) });
              }} />
          </View>)}
          <Button title={copy.save} onPress={savePortions} disabled={busy || editingMeal.amounts.some(value => {
            const amount = Number(value.replace(",", "."));
            return !Number.isFinite(amount) || amount < .01 || amount > 3000;
          })} />
          <Button title={copy.cancel} variant="secondary" disabled={busy} onPress={() => setEditingMeal(undefined)} />
        </View> : openMeal === meal.id && <View style={ui.form}>
          {meal.items.map((item, index) => <View key={index} style={ui.row}>
            <Text style={styles.body}>{item.food.name}</Text>
            <Text style={ui.label}>{number.format(item.amount)} {copy.units[item.food.unit]}</Text>
          </View>)}
          <View style={ui.row}>
            <Button title={copy.edit} onPress={() => setEditingMeal({ id: meal.id, amounts: meal.items.map(item => String(item.amount)) })} disabled={busy} variant="secondary" />
            <Button title={copy.remove} variant="destructive" disabled={busy} onPress={() => confirmRemove(() => nativeApi.DELETE("/meals/{meal_id}", {
              params: { path: { meal_id: meal.id } },
            }))} />
          </View>
        </View>}
      </Rise>)}
      {meals && meals.total > mealLimit && mealLimit < 100 && <Button title={copy.more} disabled={busy} variant="secondary" onPress={() => setMealLimit(mealLimit + 10)} />}
    </View>}
    {section === "water" && water && <View style={[styles.panel, ui.card]}>
      <Text accessibilityRole="header" style={styles.header}>{t.dashboard.water}</Text>
      <View style={ui.waterSummary}>
        <Text style={ui.stat}>{number.format(water.total_ml)} <Text style={ui.waterText}>/ {number.format(water.goal_ml)} {t.dashboard.milliliter}</Text></Text>
        <NutritionMeter value={water.total_ml} goal={water.goal_ml} color={theme.water} />
        <Text style={ui.waterText}>{water.remaining_ml > 0
          ? t.dashboard.waterRemaining.replace("{amount}", number.format(water.remaining_ml)) : t.dashboard.waterGoalReached}</Text>
      </View>
      {composer !== "water" && <Button title={t.dashboard.waterQuickAdd.replace("{amount}", number.format(water.glass_ml))}
        disabled={busy} onPress={() => saveWater(water.glass_ml)} />}
      <Button title={composer === "water" ? copy.cancel : copy.customWater} disabled={busy} variant="secondary" onPress={() => {
        setComposer(composer === "water" ? undefined : "water"); setEditingWater(undefined); setWaterAmount("");
      }} />
      {composer === "water" && <View style={ui.form}>
        <Text style={styles.body}>{t.dashboard.waterAmount}</Text>
        <TextInput accessibilityLabel={t.dashboard.waterAmount} keyboardType="number-pad" value={waterAmount}
          onChangeText={setWaterAmount} maxLength={4} editable={!busy} style={styles.input} />
        <Button title={editingWater ? copy.save : t.dashboard.waterAdd}
          disabled={busy || !/^\d+$/.test(waterAmount) || Number(waterAmount) < 1 || Number(waterAmount) > 3000}
          onPress={() => saveWater(Number(waterAmount))} />
      </View>}
      {water.entries.length === 0 && <View style={ui.empty}><Text style={styles.muted}>{copy.waterEmpty}</Text></View>}
      {water.entries.length > 0 && <Text accessibilityRole="header" style={styles.header}>{copy.waterEntries}</Text>}
      {water.entries.map(entry => <View key={entry.id} style={ui.record}>
        <View style={ui.row}>
          <Text style={styles.body}>{number.format(entry.amount_ml)} {t.dashboard.milliliter}</Text>
          <Text style={ui.label}>{time.format(new Date(entry.created_at))}</Text>
        </View>
        {editingWater !== entry.id && <View style={ui.row}>
          <Button title={copy.edit} onPress={() => { setEditingWater(entry.id); setWaterAmount(String(entry.amount_ml)); setComposer("water"); }} disabled={busy} variant="secondary" />
          <Button title={copy.remove} variant="destructive" disabled={busy} onPress={() => confirmRemove(() => nativeApi.DELETE("/water-logs/{entry_id}", {
            params: { path: { entry_id: entry.id } },
          }))} />
        </View>}
      </View>)}
      {water.total > waterLimit && waterLimit < 100 && <Button title={copy.more} disabled={busy} variant="secondary" onPress={() => setWaterLimit(waterLimit + 10)} />}
    </View>}
    {day && <View style={[styles.panel, ui.card]}>
      <View style={ui.weightActions}>
        <View style={ui.weightSummary}>
          <Text accessibilityRole="header" style={styles.header}>{copy.weight}</Text>
          {latest ? <>
            <Text style={ui.label} accessibilityLiveRegion="polite">
              {number.format(latest.weight_kg)} {copy.kg} · {formatPlanDate(latest.day, locale)}
            </Text>
          </> : weights && <Text style={ui.label}>{copy.weightEmpty}</Text>}
        </View>
        <ButtonSurface accessibilityState={{ expanded: composer === "weight" }} disabled={busy}
          style={[styles.button, styles.secondary]}
          onPress={() => { setError(""); setCamera(undefined); setWeightConfirmation(undefined); setComposer("weight"); }}>
          <View style={ui.weightIcon} accessible={false}><View style={ui.weightDial} /></View>
          <Text style={ui.sectionText}>{t.dashboard.logWeight}</Text>
        </ButtonSurface>
      </View>
      {composer === "weight" && <JournalSheet title={t.dashboard.logWeight} locked={busy} close={closeComposer}>
        <View style={ui.row}>
          <Text style={ui.label}>{formatPlanDate(day, locale)}</Text>
          <Text style={ui.label}>{copy.weightBasis}</Text>
        </View>
        <Text style={styles.body}>{copy.weightValue}</Text>
        <TextInput accessibilityLabel={copy.weightValue} keyboardType="decimal-pad" value={weightAmount}
          onChangeText={value => { setWeightAmount(value); setWeightConfirmation(undefined); }} maxLength={6} editable={!busy} style={styles.input} />
        {camera === "weight" ? <JournalCamera onCapture={photo => recognizePhoto("weight", photo)} onClose={() => setCamera(undefined)} />
          : <><Text style={styles.muted}>{copy.weightPhotoHint}</Text>
            <Button title={copy.weightPhoto} onPress={() => openCamera("weight")} disabled={busy} variant="secondary" /></>}
        {weightConfirmation && <Notice text={copy.weightConfirm.replace("{weight}", number.format(weightConfirmation.weight_kg))
          .replace("{newWeight}", number.format(Number(weightAmount.replace(",", "."))))} />}
        <Button title={weightConfirmation ? copy.confirmWeight : copy.saveWeight} disabled={busy || !/^\d{2,3}([.,]\d{1,2})?$/.test(weightAmount) ||
          Number(weightAmount.replace(",", ".")) < 30 || Number(weightAmount.replace(",", ".")) > 250}
          onPress={() => saveWeight(day, weightAmount.replace(",", "."), weightConfirmation)} />
        {!!error && <Notice text={error} alert />}
        {busy && <Notice text={copy.working} />}
      </JournalSheet>}
      {!!weights?.length && <ButtonSurface accessibilityState={{ expanded: weightHistory }}
        onPress={() => setWeightHistory(current => !current)} style={ui.historyToggle}>
        <Text style={ui.sectionText}>{copy.weightHistory}</Text>
        <Text accessible={false} style={ui.sectionText}>{weightHistory ? "−" : "+"}</Text>
      </ButtonSurface>}
      {weightHistory && weights?.map(weight => <View key={weight.day} style={[ui.record, ui.row]}>
        <View><Text style={styles.body}>{number.format(weight.weight_kg)} {copy.kg}</Text><Text style={ui.label}>{formatPlanDate(weight.day, locale)}</Text></View>
        <Button title={copy.remove} variant="destructive" disabled={busy} onPress={() => confirmRemove(() => nativeApi.DELETE("/weight-logs/{day}", {
          params: { path: { day: weight.day } },
        }))} />
      </View>)}
    </View>}
  </Screen>
  <FitTabBar active="journal" />
  </View>;
}
