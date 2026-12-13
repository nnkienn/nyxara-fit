"use client";

import { useCallback,useEffect,useEffectEvent,useRef,useState,type FormEvent } from "react";
import { apiData, type DraftItem, type MealItemDisplay, type components } from "@nyxara-fit/shared";
import { browserApi,errorText } from "@/client/api";
import { useConfirmation } from "@/components/layout/confirm-dialog";
import { useFitCopy } from "@/i18n/copy";
import { quotaExceeded } from "@/modules/settings/components/billing-plan";
import { useMealCapture } from "../meal-capture";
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
  const [history, setHistory] = useState<components["schemas"]["MealHistoryDay"]>();
  const [daily, setDaily] = useState<components["schemas"]["DailyMeals"]>();
  const [suggestions, setSuggestions] = useState<Suggestion[]>();
  const [photoReviewId, setPhotoReviewId] = useState<string>();
  const accepted = useRef(new Set<string>());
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
    const query = { day, limit: pageSize, offset };
    try {
      if (today) {
        const result = apiData(await browserApi.GET("/meals/today", { params: { query }, signal }));
        if (!signal?.aborted) setDaily(result);
      } else {
        const result = apiData(await browserApi.GET("/meals", { params: { query }, signal }));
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

  // nnkienn: cập nhật show khi trở lại web hoặc qua khung giờ của máy chủ
  useEffect(() => {
    if (!today || !daily) return;
    const controller = new AbortController();
    const { signal } = controller;
    let reading = false;

    // nnkienn: giữ thẻ theo quyết định của API, chỉ gửi một lượt đọc tại một thời điểm
    async function readRescue() {
      if (reading || document.visibilityState === "hidden") return;
      reading = true;
      setRescueError("");
      try {
        const state = apiData(await browserApi.GET("/meals/rescue", { signal }));
        if (!signal.aborted) setRescue(state);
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
    const timer = window.setInterval(readRescue, 60_000);
    window.addEventListener("focus", readRescue);
    return () => {
      controller.abort();
      window.clearInterval(timer);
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

  // nnkienn: bữa backend đã tự lưu thì đóng ô ghi, báo calo còn lại và cho hoàn tác; còn lại hiện món để chọn
  async function applyLog(result: MealLog) {
    if (result.status !== "saved" || !result.meal) {
      if (result.meal_type) setMealType(result.meal_type);
      setRecognitionVersion(current => current + 1);
      setSuggestions(result.suggestions);
      setPhotoReviewId(result.photo_review_id ?? undefined);
      return;
    }
    setSuggestions(undefined);
    setPhotoReviewId(undefined);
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
      setSuggestions(undefined);
      setPhotoReviewId(undefined);
      await applyLog(await meal.log({ text, day, meal_type: mealType }));
      form.reset();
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
    void run(async () => {
      setSuggestions(undefined);
      setPhotoReviewId(undefined);
      setDishSeed(undefined);
      let image: Blob;
      try {
        if (file.size > 20 * 1024 * 1024) throw new Error();
        const bitmap = await createImageBitmap(file);
        const canvas = document.createElement("canvas");
        try {
          const scale = Math.min(1, 768 / Math.max(bitmap.width, bitmap.height));
          canvas.width = Math.max(1, Math.round(bitmap.width * scale));
          canvas.height = Math.max(1, Math.round(bitmap.height * scale));
          const context = canvas.getContext("2d", { alpha: false });
          if (!context) throw new Error();
          context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          image = await new Promise<Blob>((resolve, reject) => {
            canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error()), "image/webp", 0.8);
          });
        } finally {
          bitmap.close();
        }
      } catch {
        setError(copy.photoInvalid);
        return;
      }
      if (image.size > 1_000_000) {
        setError(copy.photoInvalid);
        return;
      }
      const result = await browserApi.POST("/meals/log/photo", {
        params: { query: { day, meal_type: mealType } },
        headers: { "Content-Type": image.type }, body: "", bodySerializer: () => image,
      });
      if (quotaExceeded(result.error)) { setPhotoQuota(true); return; }
      if (result.response.status === 429) { setError(t.nutrition.photoLimited); return; }
      await applyLog(apiData(result));
    });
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
  function preview(items: DraftItem[], names: readonly MealItemDisplay[], photo_review_id?: string) {
    void run(async () => {
      accepted.current = new Set();
      const body = { day, items, meal_type: mealType, photo_review_id };
      const created = await meal.write(confirm_unusual => meal.createDraft({ ...body, confirm_unusual }), names, accepted.current);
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
    openComposer(entry.meal_type ?? undefined);
    void run(async () => {
      accepted.current = new Set();
      const created = await meal.write(async confirm_unusual => apiData(await browserApi.POST("/meals/{meal_id}/repeat", {
        params: { path: { meal_id: entry.id } }, body: { meal_type: entry.meal_type, confirm_unusual },
      })), entry.items.map(item => ({ name: item.food.name, amount: item.amount, unit: copy.units[item.food.unit] })), accepted.current);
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
      })), accepted.current);
      if (!saved) {
        await meal.remove(entry.id);
        setDraft(undefined);
        return;
      }
      setUndoable(saved);
      setDraft(undefined);
      setSuggestions(undefined);
      setPhotoReviewId(undefined);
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
    setSuggestions(undefined);
    setPhotoReviewId(undefined);
    setDishSeed(seed);
    setComposerVersion(current => current + 1);
    setMealType(type);
    if (!composer.current?.open) composer.current?.showModal();
  }

  return {
    photoQuota, composer, busy, draft, copy, mealType, setMealType, analyzePhoto, analyze, suggestions, preview, t, photo,
    number, confirm, remove, error, daily, history, loadError, load, openComposer, message, undoable, undo, rescue,
    macroGrams, rescueError, time, editing, savePortions, setEditing, offset, setOffset, repeat, toggleFavorite,
    dishSeed, composerVersion, rescueIndex, setRescueIndex, dismissRescue, locale, recognitionVersion,
    confirmation, mealConfirmation: meal.confirmation, photoReviewId,
  };
}
