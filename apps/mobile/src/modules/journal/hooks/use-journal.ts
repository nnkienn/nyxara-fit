import { randomUUID } from "expo-crypto";
import type { File } from "expo-file-system";
import { impactAsync,ImpactFeedbackStyle } from "expo-haptics";
import { useCameraPermissions } from "expo-camera";
import { router,useFocusEffect,useNavigation } from "expo-router";
import { useCallback,useEffect,useEffectEvent,useLayoutEffect,useRef,useState,type ComponentRef } from "react";
import { Linking,ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { apiData, mealWarningText, quotaExceeded, quotedMealItem, recognizedItem, writeMeal, type MealItemDisplay, type MealWarning, type DishItem, type DishServing, type DraftItem, type components } from "@nyxara-fit/shared";
import { nativeApi, nativeApiForProfile, nativeError } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { openFitCoach } from "@/components/navigation/fit-tab-bar";
import { useSharedCoachThread } from "@/modules/exercises/components/exercise-questions";
import { useFitStyles } from "@/components/ui/primitives";
import { useFitAppearance } from "@/components/ui/appearance";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { refreshReminders } from "@/modules/notifications/services/sync";
import { useNutritionStyles } from "../components/nutrition-summary";
import { deletePhoto, readCatalog, type QueueEntry } from "../services/offline-store";
import { queuedPhotoLimit, sendMealPhoto } from "../services/nutrition-sync";
import { useJournalData } from "./use-journal-data";
import { useNutritionQueue } from "./use-nutrition-queue";

export type Meal = components["schemas"]["Meal"];
type CameraKind = "meal" | "weight" | "barcode" | "label";
type MealLog = components["schemas"]["MealLog"];
type WeighIn = components["schemas"]["WeighIn"];
type FoodChoice = Parameters<typeof recognizedItem>[0];
type Preview = Extract<QueueEntry["data"], { kind: "meal" | "repeat" }>;
export type DishSeed = { id: string; serving?: DishServing };
export type Section = "meal" | "water" | "weight";
export type MealType = NonNullable<Meal["meal_type"]>;

// nnkienn: bảng dinh dưỡng trên Expo, ghi theo ngày hồ sơ và đọc lại số tổng từ API
export function useJournal({ capture, shortcut }: { capture: boolean; shortcut?: Section }) {
  const styles = useFitStyles();
  const ui = useNutritionStyles();
  const { theme } = useFitAppearance();
  const { t, easy, locale } = useLanguage();
  const { consumeReturnToCoach, clearReturnToCoach } = useSharedCoachThread();
  const navigation = useNavigation();
  const { top } = useSafeAreaInsets();
  const [askConfirmation, dialog] = useConfirmDialog();
  const copy = t.journal;
  const [mealType, setMealType] = useState<MealType>();
  const [describeMeal, setDescribeMeal] = useState(false);
  const [foodIndex, setFoodIndex] = useState(0);
  const [pastDay, setPastDay] = useState<string>();
  const [mealText, setMealText] = useState("");
  const [foods, setFoods] = useState<FoodChoice[]>();
  const [draft, setDraft] = useState<Meal>();
  const [photoReviewId, setPhotoReviewId] = useState<string>();
  const [camera, setCamera] = useState<CameraKind>();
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
  const [weightFromPhoto, setWeightFromPhoto] = useState(false);
  const [weightConfirmation, setWeightConfirmation] = useState<WeighIn>();
  const [photoQuota, setPhotoQuota] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [undoable, setUndoable] = useState<Meal>();
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const writing = useRef(false);
  const pendingWater = useRef(new Map<string, string>());
  const days = useRef<ComponentRef<typeof ScrollView>>(null);
  const number = new Intl.NumberFormat(locale);
  const grams = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const time = new Intl.DateTimeFormat(locale, { timeStyle: "short" });
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
  const data = useJournalData(pastDay, mealLimit, waterLimit);
  const { simple, profileId, today, meals, setMeals, water, setWater, weights, setWeights, entry, setEntry, loadError, load, offline } = data;
  const { state: queue, enqueue, discard, approve, syncing, error: queueError } = useNutritionQueue();
  const [queueEdit, setQueueEdit] = useState<{ id: string; name: string; amount: string; unit?: string | null }>();
  const [pending, setPending] = useState<QueueEntry & { data: Preview }>();
  const pendingDraft = useRef<QueueEntry & { data: Preview }>(undefined);
  const [review, setReview] = useState<QueueEntry>();
  const [dishSeed, setDishSeed] = useState<DishSeed>();
  const [rescueIndex, setRescueIndex] = useState(0);
  const day = pastDay ?? today;
  const entries = queue.profile === profileId ? queue.entries : [];
  const queuedLimit = profileId && entries.some(item => item.data.kind === "photo")
    ? queuedPhotoLimit(profileId) : undefined;
  const editingEntry = entries.find(entry => entry.id === queueEdit?.id);
  const editingItem = editingEntry?.data.kind === "meal" ? editingEntry.data.body.items[0] : undefined;
  const editedQuantity = Number(queueEdit?.amount.replace(",", "."));
  const validQueuedAmount = editingItem?.source === "dish" && editedQuantity > 0 && editedQuantity <= 100 && editedQuantity !== editingItem.quantity;


  useEffect(() => { setRescueIndex(0); }, [data.rescue?.day, data.rescue?.window?.meal_type]);

  useFocusEffect(useCallback(() => () => setCamera(undefined), []));

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  // nnkienn: tải lại nhật ký hiện tại, giữ nguyên bản nháp và ngày đang chọn
  async function refreshDay() {
    if (refreshing || busy) return;
    setRefreshing(true);
    try { await load(); } finally { setRefreshing(false); }
  }

  // nnkienn: chỉnh số cân thì bỏ xác nhận và nguồn ảnh của giá trị cũ
  function editWeight(value: string, fromPhoto = false) {
    setWeightAmount(value);
    setWeightFromPhoto(fromPhoto);
    setWeightConfirmation(undefined);
    setError("");
  }

  // nnkienn: đóng biểu mẫu bên ngoài, bằng nút đóng hoặc nút Back Android
  function closeComposer() {
    if (busy || draft) return;
    setPhotoQuota(false);
    setPending(undefined);
    pendingDraft.current = undefined;
    setReview(undefined);
    setFoods(undefined);
    setPhotoReviewId(undefined);
    setDishSeed(undefined);
    setCamera(undefined);
    editWeight("");
    setComposer(undefined);
    setEditingWater(undefined);
  }

  // nnkienn: đổi ngày lịch mà không để dữ liệu hoặc bản nháp nhảy sang ngày khác
  function selectDay(value: string) {
    if (writing.current || refreshing || draft || pending || value === day || !today || value > today) return;
    setPastDay(value === today ? undefined : value);
    setEntry(false);
    setMeals(undefined);
    setWater(undefined);
    setWeights(undefined);
    setMealLimit(10);
    setWaterLimit(10);
    setCamera(undefined);
    setComposer(undefined);
    setReview(undefined);
    setDishSeed(undefined);
    setFoods(undefined);
    setPhotoReviewId(undefined);
    setMealType(undefined);
    setMealText("");
    editWeight("");
    setWeightHistory(false);
    setWaterAmount("");
    setEditingMeal(undefined);
    setEditingWater(undefined);
    setMessage("");
  }

  // nnkienn: khóa thao tác ghi đang gửi để không tạo nhiều bản ghi từ thao tác bấm liên tiếp
  async function run(action: () => Promise<void>) {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    if (!simple) setUndoable(undefined);
    setPhotoQuota(false);
    try { await action(); }
    catch (failure) {
      if (quotaExceeded(failure)) setPhotoQuota(true);
      else setError(nativeError(failure, t));
    }
    finally { writing.current = false; setBusy(false); }
  }

  // nnkienn: bữa backend đã tự lưu thì đóng biểu mẫu, báo calo còn lại và cho hoàn tác; còn lại hiện món để chọn
  async function applyLog(result: MealLog) {
    if (result.photo_scene && result.photo_scene !== "food") {
      setError(t.nutrition.photo.scenes[result.photo_scene]);
      setFoods(undefined);
      setPhotoReviewId(undefined);
      return;
    }
    if (result.status !== "saved" || !result.meal) {
      setFoodIndex(0);
      setPhotoReviewId(result.photo_review_id ?? undefined);
      if (result.meal_type) setMealType(result.meal_type);
      setDishSeed(undefined);
      setFoods(result.suggestions.map(suggestion => {
        const size = suggestion.size ?? suggestion.default_size;
        const portion = suggestion.portions?.find(part => part.size === size && (!suggestion.unit || part.unit === suggestion.unit))
          ?? suggestion.portions?.find(part => part.size === size);
        const initial = suggestion.initial_amount ?? suggestion.photo?.selection?.quantity;
        return {
          suggestion,
          portion,
          id: suggestion.food_id ?? "",
          amount: initial != null ? String(initial) : "",
        };
      }));
      return;
    }
    void impactAsync(ImpactFeedbackStyle.Light);
    setMealText("");
    setFoods(undefined);
    setPhotoReviewId(undefined);
    setComposer(undefined);
    setUndoable(result.meal);
    setMessage(!simple && !pastDay && result.remaining_calories != null
      ? copy.mealLogged.replace("{calories}", number.format(result.meal.calories))
        .replace("{remaining}", number.format(result.remaining_calories))
      : copy.mealSaved);
    if (!simple) await load();
    if (!simple && consumeReturnToCoach()) openFitCoach();
  }

  // nnkienn: gửi nguyên câu cho backend tách món, quy gram và tự lưu khi chắc chắn
  function analyze() {
    void run(async () => {
      setFoods(undefined);
      setPhotoReviewId(undefined);
      await applyLog(apiData(await nativeApi.POST("/meals/log", { body: { text: mealText.trim(), day, meal_type: mealType } })));
    });
  }

  // nnkienn: hoàn tác bữa vừa tự lưu bằng API xóa có sẵn
  async function undo(meal: Meal) {
    if (simple) {
      const result = await askConfirmation({
        title: easy.meal.cancel, detail: easy.meal.confirmCancel, cancelLabel: t.security.cancel,
        actionLabel: easy.meal.cancel, destructive: true, large: true,
      });
      if (result !== "confirmed") return;
    }
    await run(async () => {
      apiData(await nativeApi.DELETE("/meals/{meal_id}", { params: { path: { meal_id: meal.id } } }));
      setUndoable(undefined);
      setMessage(simple ? easy.meal.deleted : copy.mealUndone);
      if (!simple) await load();
    });
  }

  // nnkienn: xin quyền sau khi chọn chụp ảnh hoặc quét mã
  async function openCamera(kind: CameraKind) {
    setError("");
    try {
      const access = permission?.granted ? permission : await requestPermission();
      if (access.granted) setCamera(kind);
      else {
        setError(copy.photoDenied);
        if (!access.canAskAgain) {
          const result = await askConfirmation({
            title: copy.photoDenied, cancelLabel: copy.cancel, actionLabel: copy.openCameraSettings,
          });
          if (result === "confirmed") await Linking.openSettings();
        }
      }
    } catch {
      setError(copy.photoDenied);
    }
  }

  // nnkienn: mở camera món từ Tổng quan và giải thích trước khi xin quyền
  const openMealShortcut = useEffectEvent(async () => {
    router.setParams({ capture: undefined });
    if (!permission?.granted) {
      const result = await askConfirmation({
        title: copy.mealPhotoHint, cancelLabel: copy.cancel, actionLabel: copy.takePhoto, large: simple,
      });
      if (result !== "confirmed") {
        clearReturnToCoach();
        return;
      }
    }
    await openCamera("meal");
    setSection("meal");
    setMealType(undefined);
    setComposer("meal");
  });

  // nnkienn: bỏ cờ quay lại chat nếu người dùng đóng camera/bảng ghi bữa giữa chừng mà không lưu
  const hadMealFlow = useRef(false);
  useEffect(() => {
    if (composer === "meal" || camera === "meal" || draft) {
      hadMealFlow.current = true;
      return;
    }
    if (hadMealFlow.current) {
      hadMealFlow.current = false;
      clearReturnToCoach();
    }
  }, [composer, camera, draft, clearReturnToCoach]);

  useEffect(() => {
    if (simple !== undefined && capture && day && permission && !busy && !draft) void openMealShortcut();
  }, [simple, capture, day, permission, busy, draft]);

  // nnkienn: mở đúng biểu mẫu khi chọn từ bảng ghi nhanh, kể cả khi đang đứng ở Dinh dưỡng
  useEffect(() => {
    if (!shortcut || simple === undefined) return;
    setMealType(undefined);
    setSection(shortcut === "water" ? "water" : "meal");
    setComposer(shortcut);
    router.setParams({ entry: undefined });
  }, [shortcut, simple]);

  // nnkienn: đọc nhãn trực tuyến, xóa ảnh sau khi điền form hoặc gặp lỗi
  async function readLabel(file: File) {
    let reading: components["schemas"]["LabelPhotoReading"] | undefined;
    try {
      await run(async () => {
        if (!profileId) return;
        const bytes = await file.bytes();
        reading = apiData(await nativeApiForProfile(profileId).POST("/foods/labels/photo", {
          headers: { "Content-Type": "image/webp" }, body: "", bodySerializer: () => bytes,
        }));
      });
      return reading;
    } finally {
      setCamera(undefined);
      deletePhoto(file);
    }
  }

  // nnkienn: gửi ảnh đã nén, chuyển sang hàng đợi nếu mất mạng và xóa tệp ngay khi đã xử lý
  async function recognizePhoto(kind: "meal" | "weight", file: File) {
    let queued = false;
    try {
      await run(async () => {
        if (!profileId) return;
        if (kind === "meal") {
          setFoods(undefined);
          setPhotoReviewId(undefined);
          setDishSeed(undefined);
          const query = { day, meal_type: mealType };
          if (offline && !day) { setError(t.offline); return; }
          try {
            if (!offline) {
              const result = await sendMealPhoto(profileId, file, query);
              if (result.response.status === 429 && !quotaExceeded(result.error)) {
                setError(t.nutrition.photoLimited);
                return;
              }
              await applyLog(apiData(result));
              return;
            }
          } catch (failure) {
            if (!(failure instanceof TypeError) || !day) throw failure;
          }
          await enqueue({ id: randomUUID(), created: Date.now(), data: { kind: "photo", query, file: file.name } });
          queued = true;
          setComposer(undefined);
          setMessage(t.nutrition.queued);
        } else {
          if (weightFromPhoto) editWeight("");
          const bytes = await file.bytes();
          const result = apiData(await nativeApi.POST("/weight-logs/recognition/photo", {
            headers: { "Content-Type": "image/webp" }, body: "", bodySerializer: () => bytes,
          }));
          if (result.weight_kg == null) setError(t.weightPhoto.invalid);
          else editWeight(result.weight_kg.toLocaleString(locale, { maximumFractionDigits: 20 }), true);
        }
      });
    } finally {
      try { if (!queued) deletePhoto(file); } finally { setCamera(undefined); }
    }
  }

  // nnkienn: mở món đã nhận diện khi đồng bộ, giữ ngày gốc của ảnh
  function reviewPhoto(entry: QueueEntry) {
    if (entry.data.kind !== "review") return;
    setReview(entry);
    setSection("meal");
    setComposer("meal");
    setMealType(entry.data.result.meal_type ?? undefined);
    void applyLog(entry.data.result);
  }

  // nnkienn: thay món hoặc khẩu phần trong mẫu hiện tại
  function changeFood(index: number, values: Partial<FoodChoice>) {
    setFoods(current => current?.map((food, position) => position === index ? { ...food, ...values } : food));
  }

  // nnkienn: báo số mới cho đúng món theo lựa chọn người dùng vừa bấm
  function revisePhoto(index: number, selection: components["schemas"]["DishSelection"]) {
    const photo = foods?.[index]?.suggestion.photo;
    if (!photo || !photoReviewId || !profileId) return;
    void run(async () => {
      const suggestion = apiData(await nativeApiForProfile(profileId).POST("/meals/log/photo/portion", {
        body: { photo_review_id: photoReviewId, photo_item_id: photo.item_id, selection },
      }));
      changeFood(index, { suggestion, picked: undefined, amount: String(selection.quantity) });
    });
  }

  // nnkienn: lấy món ngoài kho từ đúng quan sát đã lưu, vẫn chờ người dùng duyệt
  function quotePhoto(index: number, amount?: number) {
    const photo = foods?.[index]?.suggestion.photo;
    if (!photo || !photoReviewId || !profileId) return;
    void run(async () => {
      const quote = apiData(await nativeApiForProfile(profileId).POST("/meals/estimate", {
        body: { photo_review_id: photoReviewId, photo_item_id: photo.item_id, amount },
      }));
      const item = quote.item && quotedMealItem(quote, quote.item.amount);
      if (!item || !quote.item) { setError(quote.message ?? t.nutrition.manual); return; }
      changeFood(index, {
        picked: { item, display: { name: quote.item.food.name, amount: quote.item.amount, unit: t.plan.gram } },
      });
    });
  }

  // nnkienn: hiển thị quyết định ghi bữa theo đúng món và số liệu cảnh báo từ backend
  async function checkWarnings(warnings: MealWarning[], names: readonly MealItemDisplay[]) {
    const labels = t.nutrition.warnings;
    return await askConfirmation({
      title: labels.title, detail: mealWarningText(warnings, names, t, locale, simple),
      cancelLabel: labels.edit, actionLabel: labels.save, large: simple,
    }) === "confirmed";
  }

  // nnkienn: dùng tên và đơn vị gốc khi kiểm lại bữa đã có dữ liệu máy chủ
  function mealNames(meal: Meal, amounts?: number[]) {
    return meal.items.map((item, index) => ({
      name: item.food.name, amount: amounts?.[index] ?? item.amount, unit: copy.units[item.food.unit],
    }));
  }

  // nnkienn: chuyển đúng lựa chọn ảnh hoặc chữ sang mã bản nháp theo item_kind từ backend
  function selectionForFood(food: FoodChoice) {
    const { recipe_id, name, item_kind, max_quantity } = food.suggestion;
    if (item_kind === "recipe" && recipe_id) {
      const quantity = Number(food.amount.replace(",", "."));
      if (!(quantity > 0 && quantity <= (max_quantity ?? 20))) return;
      return { item: { source: "recipe" as const, recipe_id, quantity },
        display: { name, amount: quantity, unit: copy.units.serving } };
    }
    return recognizedItem(food, t.plan.gram);
  }
  const selectedFoods = foods?.filter(food => !food.skipped).map(selectionForFood);

  // nnkienn: gửi món đã chọn lên backend để xem trước dinh dưỡng
  function preview(items?: DraftItem[], names?: readonly MealItemDisplay[], skipIndex?: number, sharedReview?: string) {
    if (offline) { setError(t.offline); return; }
    const fromRecognition = !items;
    if (!items) {
      const selections = skipIndex === undefined ? selectedFoods : foods
        ?.filter((food, index) => !food.skipped && index !== skipIndex).map(selectionForFood);
      if (!selections?.every(entry => entry !== undefined)) return;
      items = selections.map(entry => entry.item);
      names = selections.map(entry => entry.display);
    }
    if (!items.length || (!day && !simple)) return;
    const logDay = fromRecognition && review?.data.kind === "review" ? review.data.result.day ?? day : day;
    const photo_review_id = fromRecognition ? photoReviewId : undefined;
    void run(async () => {
      const share = !!photo_review_id && (simple ? await askConfirmation({
        title: easy.shareEdits.ask, cancelLabel: easy.shareEdits.no, actionLabel: easy.shareEdits.yes, large: true,
      }) === "confirmed" : photo_review_id === sharedReview);
      const body = { day: logDay, meal_type: mealType, items, photo_review_id, share_corrections: share,
        photo_item_ids: share ? foods?.filter((food, index) => !food.skipped && index !== skipIndex)
          .map(food => food.suggestion.photo!.item_id) : undefined };
      pendingDraft.current = undefined;
      const created = await writeMeal<Meal>(async confirm_unusual => apiData(await nativeApi.POST("/meals/drafts", {
        body: { ...body, confirm_unusual },
      })), warnings => checkWarnings(warnings, names ?? []));
      if (created) setDraft(created);
    });
  }

  // nnkienn: hiện bản nháp máy chủ hoặc giữ yêu cầu có UUID và số tạm tính nếu kết nối lỗi
  function previewQueued(data: Preview, names: readonly MealItemDisplay[]) {
    if (!day || writing.current) return;
    const id = randomUUID();
    const entry: QueueEntry & { data: Preview } = { id, created: Date.now(), data };
    entry.data.body = { ...entry.data.body, client_id: id };
    void run(async () => {
      pendingDraft.current = entry;
      if (!offline) {
        try {
          const created = await writeMeal<Meal>(async confirm_unusual => {
            if (data.kind === "repeat") {
              return apiData(await nativeApi.POST("/meals/{meal_id}/repeat", {
                params: { path: { meal_id: data.meal.id } }, body: { ...data.body, confirm_unusual },
              }));
            }
            return apiData(await nativeApi.POST("/meals/drafts", { body: { ...data.body, confirm_unusual } }));
          }, warnings => checkWarnings(warnings, names));
          if (created) setDraft(created);
          else {
            pendingDraft.current = undefined;
            if (data.kind === "repeat") setError(t.nutrition.editRepeat);
          }
          return;
        } catch (failure) {
          if (!(failure instanceof TypeError)) throw failure;
        }
      }
      setPending(entry);
    });
  }

  // nnkienn: dùng số tạm tính chỉ cho món kho đủ điều kiện xếp hàng khi mất mạng
  function previewDish(item: DishItem, name: string, servingCalories?: number) {
    const names = [{ name, amount: item.quantity, unit: item.unit ?? undefined }];
    if (servingCalories == null) { preview([item], names); return; }
    previewQueued({ kind: "meal", name, calories: servingCalories * item.quantity,
      body: { day, meal_type: mealType, items: [item] } }, names);
  }

  // nnkienn: cho mở lại cảnh báo đã lưu mà vẫn giữ UUID sau khi mất kết nối
  function confirmQueued(entry: QueueEntry) {
    const { data, warnings } = entry;
    if (offline || !warnings?.length || (data.kind !== "meal" && data.kind !== "repeat")) return;
    const names = data.kind === "repeat" ? mealNames(data.meal) : data.body.items.map(item => ({
      name: data.name, amount: "quantity" in item ? item.quantity ?? undefined : item.amount,
      unit: "unit" in item ? item.unit ?? undefined : t.plan.gram,
    }));
    void run(async () => {
      if (await checkWarnings(warnings, names)) {
        await approve(entry.id);
        return;
      }
      const item = data.kind === "meal" && data.body.items.length === 1 ? data.body.items[0] : undefined;
      if (item?.source === "dish") {
        setQueueEdit({ id: entry.id, name: data.kind === "meal" ? data.name : "", amount: String(item.quantity), unit: item.unit });
      } else setError(t.nutrition.editRepeat);
    });
  }

  // nnkienn: thay lượng đã sửa, giữ hàng đợi và chỉ đổi client_id khi nội dung ghi đổi
  function saveQueuedAmount() {
    if (!queueEdit) return;
    const entry = entries.find(item => item.id === queueEdit.id);
    const data = entry?.data;
    if (!entry || data?.kind !== "meal" || !entry.warnings?.length) return;
    const [item] = data.body.items;
    const quantity = editedQuantity;
    if (item?.source !== "dish" || !validQueuedAmount) return;
    void run(async () => {
      const catalog = await readCatalog();
      const portion = catalog?.dishes.find(dish => dish.id === item.dish_id)?.portions
        .find(part => part.size === item.size && part.unit === item.unit);
      await enqueue({ ...entry, warnings: undefined, data: {
        ...data, calories: portion ? portion.item.calories * quantity : null,
        body: { ...data.body, client_id: randomUUID(), confirm_unusual: undefined, items: [{ ...item, quantity }] },
      } });
      setQueueEdit(undefined);
    });
  }

  // nnkienn: đổi dấu yêu thích và đọc lại trạng thái của bữa từ máy chủ
  function toggleFavorite(entry: Meal) {
    void run(async () => {
      const params = { path: { meal_id: entry.id } };
      if (entry.is_favorite) apiData(await nativeApi.DELETE("/meals/{meal_id}/favorite", { params }));
      else apiData(await nativeApi.PUT("/meals/{meal_id}/favorite", { params }));
      await load();
    });
  }

  // nnkienn: lặp lại bữa cũ với ngày đang ghi và xác nhận trước khi đưa vào hàng đợi
  function repeat(meal: Meal, targetDay = day) {
    setSection("meal");
    setComposer("meal");
    setCamera(undefined);
    setMealType(meal.meal_type ?? undefined);
    setFoods(undefined);
    setPhotoReviewId(undefined);
    setDishSeed(undefined);
    previewQueued({ kind: "repeat", meal, body: { day: targetDay, meal_type: meal.meal_type } }, mealNames(meal));
  }

  // nnkienn: lưu bữa trên máy sau khi người dùng xác nhận số tạm tính
  async function savePending(entry: QueueEntry & { data: Preview }) {
    await enqueue(entry);
    if (review) await discard(review);
    setReview(undefined);
    setPending(undefined);
    pendingDraft.current = undefined;
    setComposer(undefined);
    setMessage(t.nutrition.queued);
  }

  // nnkienn: xác nhận bỏ bữa hoặc ảnh đang chờ đồng bộ
  async function discardEntry(entry: QueueEntry) {
    if (await askConfirmation({ title: copy.confirmDelete, cancelLabel: copy.cancel, actionLabel: copy.remove, destructive: true, large: simple }) !== "confirmed") return;
    await run(() => discard(entry));
  }

  // nnkienn: ẩn thẻ qua backend cho mọi thiết bị của hồ sơ
  function dismissRescue() {
    void run(async () => {
      apiData(await nativeApi.POST("/meals/rescue/dismiss"));
      data.setRescue(undefined);
    });
  }

  // nnkienn: xác nhận hoặc hủy bản nháp bằng cùng định danh đã cấp
  function finishMeal(meal: Meal, confirm: boolean) {
    const params = { path: { meal_id: meal.id } };
    void run(async () => {
      if (confirm) {
        let saved: Meal | undefined;
        try {
          saved = await writeMeal<Meal>(async confirm_unusual => apiData(await nativeApi.PUT("/meals/{meal_id}/confirmation", {
            params: { ...params, query: { confirm_unusual } },
          })), warnings => checkWarnings(warnings, mealNames(meal)));
        } catch (failure) {
          if (!(failure instanceof TypeError) || !pendingDraft.current) throw failure;
          await savePending(pendingDraft.current);
          setDraft(undefined);
          return;
        }
        if (!saved) {
          apiData(await nativeApi.DELETE("/meals/{meal_id}", { params }));
          pendingDraft.current = undefined;
          setDraft(undefined);
          return;
        }
        if (review) await discard(review);
        setReview(undefined);
        pendingDraft.current = undefined;
        setUndoable(saved);
        void impactAsync(ImpactFeedbackStyle.Light);
        setMealText("");
        setFoods(undefined);
        setPhotoReviewId(undefined);
        setComposer(undefined);
        setMessage(copy.mealSaved);
        refreshReminders();
        if (!simple) await load();
        if (!simple && consumeReturnToCoach()) openFitCoach();
      } else {
        apiData(await nativeApi.DELETE("/meals/{meal_id}", { params }));
        pendingDraft.current = undefined;
      }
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
      refreshReminders();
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
      editWeight("");
      setComposer(undefined);
      setMessage(copy.weightSaved);
      await load();
    });
  }

  // nnkienn: xác nhận xóa rồi làm mới tổng và lịch sử từ máy chủ
  async function confirmRemove(action: () => Promise<{ response: Response; error?: unknown }>) {
    const result = await askConfirmation({
      title: copy.confirmDelete, cancelLabel: copy.cancel, actionLabel: copy.remove, destructive: true,
    });
    if (result === "confirmed") await run(async () => { apiData(await action()); await load(); });
  }

  // nnkienn: sửa khẩu phần bằng API, cập nhật tổng từ phản hồi ngày
  function savePortions() {
    if (!editingMeal) return;
    const { id, amounts } = editingMeal;
    const logged = meals?.meals.find(meal => meal.id === id);
    if (!logged) return;
    const values = amounts.map(amount => Number(amount.replace(",", ".")));
    void run(async () => {
      const saved = await writeMeal(async confirm_unusual => apiData(await nativeApi.PUT("/meals/{meal_id}/portions", {
        params: { path: { meal_id: id } }, body: { amounts: values, confirm_unusual },
      })), warnings => checkWarnings(warnings, mealNames(logged, values)));
      if (!saved) return;
      setEditingMeal(undefined);
      await load();
    });
  }

  // nnkienn: xác nhận hủy bản nháp trước khi quay về bước sửa khẩu phần
  async function cancelSimpleDraft(meal: Meal) {
    const result = await askConfirmation({
      title: copy.confirmDelete, cancelLabel: t.security.cancel, actionLabel: copy.cancel, destructive: true, large: true,
    });
    if (result === "confirmed") finishMeal(meal, false);
  }


  const mealSlotTypes: MealType[] = meals?.meal_slots?.length
    ? meals.meal_slots.map(slot => slot.meal_type).filter((type): type is MealType => type !== null)
    : (Object.keys(copy.mealTypes) as MealType[]);

  return {
    photoQuota, setPhotoQuota, queuedLimit, simple, top, loadError, t, load, foods, foodIndex, setError, draft, cancelSimpleDraft, setFoodIndex, setFoods,
    describeMeal, message, undoable, setDescribeMeal, easy, dialog, styles, error, copy, busy, finishMeal, undo,
    changeFood, preview, selectedFoods, mealText, setMealText, ui, analyze, mealType, setMealType, mealSlotTypes, weights, day, section, composer,
    photoReviewId, revisePhoto, quotePhoto,
    meals, setCamera, setComposer, openMeal, number, setOpenMeal, theme, time, grams, editingMeal, setEditingMeal,
    savePortions, confirmRemove, refreshing, refreshDay, today, selectDay, days, locale, weekday, entry, setSection,
    water, closeComposer, camera, recognizePhoto, readLabel, openCamera, mealLimit, setMealLimit, saveWater, setEditingWater,
    setWaterAmount, waterAmount, editingWater, waterLimit, setWaterLimit, weightFromPhoto, weightAmount,
    editWeight, weightConfirmation, saveWeight, weightHistory, setWeightHistory,
    underlogged: meals?.nutrition_status === "possibly_underlogged",
    profileId, offline, catalogError: data.catalogError, entries, syncing, queueError, reviewPhoto, discard,
    pending, setPending, savePending: () => pending && run(() => savePending(pending)), repeat, toggleFavorite, previewDish,
    discardEntry, confirmQueued, queueEdit, setQueueEdit, saveQueuedAmount, validQueuedAmount, review, dishSeed, setDishSeed, rescue: data.rescue, rescueIndex, setRescueIndex, dismissRescue,
  };
}
