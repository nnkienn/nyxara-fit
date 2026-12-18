"use client";

import { useCallback,useEffect,useEffectEvent,useRef,useState,type FormEvent } from "react";
import { apiData, FitApiError, quotaExceeded, type DraftItem, type TodayMeals, type MealItemDisplay, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { useConfirmation } from "@/components/layout/confirm-dialog";
import { useFitCopy } from "@/i18n/copy";
import { compressMealPhoto, useMealCapture } from "../meal-capture";
import { useMealActions,type MealType } from "../use-meal-actions";

type Meal = components["schemas"]["Meal"];
type Suggestion = components["schemas"]["MealSuggestion"];
import type { DishSeed } from "../components/dish-picker";

type MealLog = components["schemas"]["MealLog"];
export const pageSize = 10;

// nnkienn: tìm món, đọc bản nháp được tính sẵn và xác nhận trước khi cộng vào ngày
export function useMealJournal({ day, today, targetVersion, onLockChange, onChange }: {
  day: string; today: boolean; targetVersion: number; onLockChange: (state: "busy" | "draft" | undefined) => void;
  onChange: () => void;
}) {

  const { requestConfirmation, confirmation } = useConfirmation();
  const { t, locale } = useFitCopy();
  const copy = t.journal;
  const { photo, setPhoto } = useMealCapture();
  const processedPhoto = useRef<File>(undefined);
  const composer = useRef<HTMLDialogElement>(null);
  const meal = useMealActions();
  const { busy, error, setError } = meal;
  const [photoQuota, setPhotoQuota] = useState(false);
  const [photoWait, setPhotoWait] = useState(false);
  const [history, setHistory] = useState<components["schemas"]["MealHistoryDay"]>();
  const [daily, setDaily] = useState<TodayMeals>();
  const [suggestions, setSuggestions] = useState<Suggestion[]>();
  const [photoReviewId, setPhotoReviewId] = useState<string>();
  const [draft, setDraft] = useState<Meal>();
  const [editing, setEditing] = useState<Meal>();
  const [mealType, setMealType] = useState<MealType>();
  const [rescue, setRescue] = useState<components["schemas"]["MealRescue"]>();
  const [rescueIndex, setRescueIndex] = useState(0);
  const [dishSeed, setDishSeed] = useState<DishSeed>();
  const [composerVersion, setComposerVersion] = useState(0);
  const [recognitionVersion, setRecognitionVersion] = useState(0);
  const [rescueError, setRescueError] = useState("");
  const [offset, setOffset] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState("");
  const [undoable, setUndoable] = useState<Meal>();
  const number = new Intl.NumberFormat(locale);
  const macroGrams = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const time = new Intl.DateTimeFormat(locale, { timeStyle: "short" });

  // nnkienn: đọc tổng cả ngày và đúng trang danh sách từ API
  const load = useCallback(async (signal?: AbortSignal) => {
    setLoadError("");
    const query = { limit: pageSize, offset };
    try {
      if (today) {
        const result = apiData(await browserApi.GET("/meals/today", { params: { query }, signal }));
        if (!signal?.aborted) setDaily(result);
      } else {
        const result = apiData(await browserApi.GET("/meals", { params: { query: { day, ...query } }, signal }));
        if (!signal?.aborted) setHistory(result);
      }
    } catch (failure) {
      if (!signal?.aborted) setLoadError(errorText(failure, t.error, t.offline));
    }
  }, [day, offset, t.error, t.offline, today]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load, targetVersion]);

  // nnkienn: hẹn làm mới đúng mốc refresh_at do backend trả về thay vì polling cố định mỗi phút
  useEffect(() => {
    if (!today || !daily) return;
    const controller = new AbortController();
    const { signal } = controller;
    let reading = false;
    let timer: number | undefined;

    // nnkienn: giữ thẻ theo quyết định của API, chỉ gửi một lượt đọc tại một thời điểm
    async function readRescue() {
      if (reading || document.visibilityState === "hidden") return;
      reading = true;
      setRescueError("");
      window.clearTimeout(timer);
      timer = undefined;
      try {
        const state = apiData(await browserApi.GET("/meals/rescue", { signal }));
        if (signal.aborted) return;
        setRescue(state);
        if (state.refresh_at) {
          const delay = Math.min(2_147_483_647, Math.max(1000, Date.parse(state.refresh_at) - Date.now()));
          if (Number.isFinite(delay)) timer = window.setTimeout(() => void readRescue(), delay);
        }
      } catch (failure) {
        if (!signal.aborted) {
          setRescue(undefined);
          setRescueError(errorText(failure, t.error, t.offline));
        }
      } finally {
        reading = false;
      }
    }

    void readRescue();
    window.addEventListener("focus", readRescue);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      window.removeEventListener("focus", readRescue);
    };
  }, [daily, today, t.error, t.offline]);

  useEffect(() => { setRescueIndex(0); }, [rescue?.day, rescue?.window?.meal_type]);

  useEffect(() => {
    onLockChange(draft ? "draft" : busy ? "busy" : undefined);
  }, [busy, draft, onLockChange]);

  // nnkienn: gom lỗi thao tác nhưng giữ trạng thái tải lịch sử riêng
  function run(action: () => Promise<void>) {
    return meal.run(async () => {
      setMessage("");
      setPhotoQuota(false);
      await action();
    });
  }

  // nnkienn: quay lại ô nhập thì bỏ cả nhận dạng lẫn mã ảnh đi kèm
  function clearRecognition() {
    setSuggestions(undefined);
    setPhotoReviewId(undefined);
  }

  // nnkienn: cho phép thoát chi tiết món gợi ý về màn ghi bữa chính
  function clearDishSeed() {
    setDishSeed(undefined);
  }

  // nnkienn: bữa backend đã tự lưu thì đóng ô ghi, báo calo còn lại và cho hoàn tác; còn lại hiện món để chọn
  async function applyLog(result: MealLog) {
    if (result.photo_scene && result.photo_scene !== "food") {
      setError(t.nutrition.photo.scenes[result.photo_scene]);
      return;
    }
    if (result.status !== "saved" || !result.meal) {
      if (result.meal_type) setMealType(result.meal_type);
      setRecognitionVersion(current => current + 1);
      setSuggestions(result.suggestions);
      setPhotoReviewId(result.photo_review_id ?? undefined);
      return;
    }
    clearRecognition();
    composer.current?.close();
    setUndoable(result.meal);
    setMessage(today && result.remaining_calories != null
      ? copy.mealLogged.replace("{calories}", number.format(result.meal.calories))
        .replace("{remaining}", number.format(result.remaining_calories))
      : copy.mealSaved);
    onChange();
    if (offset === 0) await load();
    else setOffset(0);
  }

  // nnkienn: gửi nguyên câu cho backend tách món, quy gram và tự lưu khi chắc chắn
  function analyze(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const text = String(new FormData(form).get("meal")).trim();
    if (!text) return;
    void run(async () => {
      clearRecognition();
      const result = await meal.log({ text, day, meal_type: mealType });
      await applyLog(result);
      if (result.status === "saved") form.reset();
    });
  }

  // nnkienn: hoàn tác bữa vừa tự lưu bằng API xóa có sẵn
  function undo(entry: Meal) {
    void run(async () => {
      await meal.remove(entry.id);
      setUndoable(undefined);
      setMessage(copy.mealUndone);
      onChange();
      await load();
    });
  }

  // nnkienn: nén còn 768 px và bỏ metadata ảnh trước khi gửi đến API ghi bữa
  function analyzePhoto(file: File) {
    setPhotoWait(true);
    void run(async () => {
      clearRecognition();
      setDishSeed(undefined);
      let image: Blob;
      try { image = await compressMealPhoto(file); }
      catch { setError(copy.photoInvalid); return; }
      try {
        const logged = apiData(await browserApi.POST("/meals/log/photo", {
          params: { query: { day, meal_type: mealType } },
          headers: { "Content-Type": image.type }, body: "", bodySerializer: () => image,
        }));
        await applyLog(logged);
      } catch (failure) {
        if (quotaExceeded(failure)) { setPhotoQuota(true); return; }
        if (failure instanceof FitApiError && failure.status === 429) { setError(t.nutrition.photoLimited); return; }
        throw failure;
      }
    }).finally(() => setPhotoWait(false));
  }

  // nnkienn: dùng chung bước nhận dạng và giữ bản nháp đang chờ xác nhận
  const analyzeCapturedPhoto = useEffectEvent(analyzePhoto);
  useEffect(() => {
    if (!photo || busy || draft || processedPhoto.current === photo) return;
    processedPhoto.current = photo;
    if (!composer.current?.open) openComposer();
    setPhoto(undefined);
    analyzeCapturedPhoto(photo);
  }, [photo, busy, draft, setPhoto]);

  // nnkienn: tạo bản nháp từ món và gram đã được người dùng kiểm tra
  function preview(items: DraftItem[], names: readonly MealItemDisplay[], photo_review_id?: string, shared?: string[]) {
    void run(async () => {
      const body = { day, items, meal_type: mealType, photo_review_id,
        share_corrections: !!shared, photo_item_ids: shared };
      const created = await meal.write(confirm_unusual => meal.createDraft({ ...body, confirm_unusual }), names);
      if (created) setDraft(created);
    });
  }

  // nnkienn: đổi dấu yêu thích và đọc lại trạng thái của bữa từ máy chủ
  function toggleFavorite(entry: Meal) {
    void run(async () => {
      const params = { path: { meal_id: entry.id } };
      if (entry.is_favorite) apiData(await browserApi.DELETE("/meals/{meal_id}/favorite", { params }));
      else apiData(await browserApi.PUT("/meals/{meal_id}/favorite", { params }));
      await load();
    });
  }

  // nnkienn: lấy lại bữa cũ thành bản nháp trước khi xác nhận
  function repeat(entry: Meal) {
    if (!composer.current?.open) openComposer(entry.meal_type ?? undefined);
    void run(async () => {
      const created = await meal.write(async confirm_unusual => apiData(await browserApi.POST("/meals/{meal_id}/repeat", {
        params: { path: { meal_id: entry.id } }, body: { meal_type: entry.meal_type, confirm_unusual },
      })), entry.items.map(item => ({ name: item.food.name, amount: item.amount, unit: copy.units[item.food.unit] })));
      if (created) setDraft(created);
      else setError(t.nutrition.editRepeat);
    });
  }

  // nnkienn: lưu lựa chọn ẩn theo hồ sơ và lấy lại thẻ từ backend
  function dismissRescue() {
    void run(async () => {
      apiData(await browserApi.POST("/meals/rescue/dismiss"));
      setRescue(undefined);
    });
  }

  // nnkienn: xác nhận cùng mã bản nháp để thao tác có thể gửi lại an toàn
  function confirm(entry: Meal) {
    void run(async () => {
      const saved = await meal.write(flag => meal.confirm(entry.id, flag), entry.items.map(item => ({
        name: item.food.name, amount: item.amount, unit: copy.units[item.food.unit],
      })));
      if (!saved) {
        await meal.remove(entry.id);
        setDraft(undefined);
        return;
      }
      setUndoable(saved);
      setDraft(undefined);
      clearRecognition();
      setMessage(copy.mealSaved);
      composer.current?.close();
      onChange();
      if (offset === 0) await load();
      else setOffset(0);
    });
  }

  // nnkienn: xác nhận xóa bữa đã ghi, cho hủy nháp ngay từ màn xem trước
  async function remove(entry: Meal) {
    if (entry.id !== draft?.id && !await requestConfirmation(copy.confirmDelete, copy.remove, true)) return;
    void run(async () => {
      await meal.remove(entry.id);
      if (undoable?.id === entry.id) setUndoable(undefined);
      if (draft?.id === entry.id) setDraft(undefined);
      else {
        onChange();
        if (offset > 0 && (history ?? daily)?.meals.length === 1) setOffset(current => current - pageSize);
        else await load();
      }
      if (editing?.id === entry.id) setEditing(undefined);
    });
  }

  // nnkienn: chỉ gửi khẩu phần khi chỉnh bữa, dùng nhãn và phép tính đã lưu ở backend
  function savePortions(event: FormEvent<HTMLFormElement>, entry: Meal) {
    event.preventDefault();
    const amounts = new FormData(event.currentTarget).getAll("amount").map(Number);
    void run(async () => {
      const saved = await meal.write(async confirm_unusual => apiData(await browserApi.PUT("/meals/{meal_id}/portions", {
        params: { path: { meal_id: entry.id } }, body: { amounts, confirm_unusual },
      })), entry.items.map((item, index) => ({ name: item.food.name, amount: amounts[index], unit: copy.units[item.food.unit] })));
      if (!saved) return;
      setEditing(undefined);
      await load();
    });
  }

  // nnkienn: mở ô ghi bữa với loại bữa đã chọn sẵn khi bấm + ở nhóm bữa
  function openComposer(type?: MealType, seed?: DishSeed) {
    setPhotoQuota(false);
    setError("");
    clearRecognition();
    setDishSeed(seed);
    setComposerVersion(current => current + 1);
    setMealType(type);
    if (!composer.current?.open) composer.current?.showModal();
  }

  return {
    day, clearRecognition, clearDishSeed, photoQuota, photoWait, composer, busy, draft, copy, mealType, setMealType, analyzePhoto, analyze, suggestions, preview, t, photo,
    number, confirm, remove, error, daily, history, loadError, load, openComposer, message, undoable, undo, rescue,
    macroGrams, rescueError, time, editing, savePortions, setEditing, offset, setOffset, repeat, toggleFavorite,
    dishSeed, composerVersion, rescueIndex, setRescueIndex, dismissRescue, locale, recognitionVersion,
    confirmation, mealConfirmation: meal.confirmation, photoReviewId,
  };
}
