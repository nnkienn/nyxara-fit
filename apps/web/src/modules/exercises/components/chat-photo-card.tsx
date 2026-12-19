"use client";

import { useId, useState } from "react";
import {
  apiData, FitApiError, mealItemNutrition, quotaExceeded, weightInput,
  type DraftItem, type MealItemDisplay, type components,
} from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { NavIcon, Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { QuotaNotice } from "@/modules/settings/components/billing-plan";
import { ManualMeal } from "@/modules/journal/components/manual-meal";
import { MealRecognition } from "@/modules/journal/components/meal-recognition";
import { compressMealPhoto } from "@/modules/journal/meal-capture";
import { useMealActions } from "@/modules/journal/use-meal-actions";

type Meal = components["schemas"]["Meal"];
type MealLog = components["schemas"]["MealLog"];
type LabelReading = components["schemas"]["LabelPhotoReading"];
type WeightReading = components["schemas"]["WeightPhotoReading"];
type WeighIn = components["schemas"]["WeighIn"];

export type ChatPhotoKind = "meal" | "label" | "scale";

// nnkienn: 6e trạng thái một thẻ ảnh đính ngay trong bong bóng chat
export type ChatPhotoEntry = {
  id: string;
  kind: ChatPhotoKind;
  loading: boolean;
  day?: string;
  mealLog?: MealLog;
  labelReading?: LabelReading;
  weightReading?: WeightReading;
  error?: string;
  limited?: boolean;
};

// nnkienn: 6e thanh chọn 3 loại ảnh (món ăn, nhãn dinh dưỡng, mặt cân) đặt gọn phía trên composer
export function ChatPhotoBar({ disabled, onSelect }: {
  disabled?: boolean; onSelect: (kind: ChatPhotoKind, file: File) => void;
}) {
  const { t } = useFitCopy();
  const baseId = useId();
  const kinds: { kind: ChatPhotoKind; label: string }[] = [
    { kind: "meal", label: t.coach.photoMeal },
    { kind: "label", label: t.coach.photoLabel },
    { kind: "scale", label: t.coach.photoScale },
  ];
  return <div className="fit-coach-photo-bar" role="group" aria-label={t.journal.captureMeal}>
    {kinds.map(({ kind, label }) => {
      const id = `${baseId}-${kind}`;
      return <span key={kind} className="fit-coach-camera-wrap">
        <input id={id} className="fit-meal-photo-input" type="file" accept="image/*"
          capture="environment" disabled={disabled} aria-label={label}
          onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) onSelect(kind, file);
          }} />
        <label htmlFor={id} className="secondary fit-coach-photo-choice">
          <NavIcon name="camera" /><span>{label}</span>
        </label>
      </span>;
    })}
  </div>;
}

// nnkienn: 6e nút camera mở thanh chọn loại ảnh ngay cạnh ô nhập chat (vùng chạm ≥44px)
export function ChatPhotoPicker({ disabled, open, onToggle }: {
  disabled?: boolean; open: boolean; onToggle: () => void;
}) {
  const { t } = useFitCopy();
  return <button type="button" className="fit-coach-camera" disabled={disabled}
    aria-label={t.journal.captureMeal} aria-expanded={open} title={t.journal.captureMeal}
    onClick={onToggle}>
    <NavIcon name="camera" />
  </button>;
}

// nnkienn: 6e gửi ảnh đã nén/xoá EXIF lên đúng API sẵn có của Nhật ký theo loại ảnh
export async function analyzeChatPhoto(kind: ChatPhotoKind, file: File): Promise<{
  day: string; mealLog?: MealLog; labelReading?: LabelReading; weightReading?: WeightReading;
}> {
  const image = await compressMealPhoto(file);
  const profile = apiData(await browserApi.GET("/profiles/me"));
  const day = profile.today;
  if (kind === "meal") {
    const mealLog = apiData(await browserApi.POST("/meals/log/photo", {
      params: { query: { day } },
      headers: { "Content-Type": image.type }, body: "", bodySerializer: () => image,
    }));
    return { day, mealLog };
  }
  if (kind === "label") {
    const labelReading = apiData(await browserApi.POST("/foods/labels/photo", {
      headers: { "Content-Type": image.type }, body: "", bodySerializer: () => image,
    }));
    return { day, labelReading };
  }
  const weightReading = apiData(await browserApi.POST("/weight-logs/recognition/photo", {
    headers: { "Content-Type": image.type }, body: "", bodySerializer: () => image,
  }));
  return { day, weightReading };
}

// nnkienn: 6e thẻ xem trước và xác nhận ảnh ngay trong bong bóng chat, dùng lại component Nhật ký
export function ChatPhotoCard({ entry }: { entry: ChatPhotoEntry }) {
  const { t, locale } = useFitCopy();
  const meal = useMealActions();
  const [draft, setDraft] = useState<Meal>();
  const [savedMeal, setSavedMeal] = useState<Meal | undefined>(
    entry.mealLog?.status === "saved" ? entry.mealLog.meal ?? undefined : undefined,
  );
  const [dismissed, setDismissed] = useState(false);
  const [weightValue, setWeightValue] = useState(
    entry.weightReading?.weight_kg != null ? String(entry.weightReading.weight_kg) : "",
  );
  const [weightConfirm, setWeightConfirm] = useState<WeighIn>();
  const [savedWeight, setSavedWeight] = useState<number>();
  const [weightError, setWeightError] = useState("");
  const [savingWeight, setSavingWeight] = useState(false);
  const number = new Intl.NumberFormat(locale);
  const day = entry.day ?? "";

  if (entry.loading) {
    return <p className="fit-coach-message fit-coach-pending" role="status">{t.coach.photoReading}</p>;
  }
  if (entry.limited) return <QuotaNotice />;
  if (entry.error) return <div className="fit-coach-message fit-coach-error"><p role="alert">{entry.error}</p></div>;

  // nnkienn: tạo bản nháp bằng client_id cố định theo thẻ ảnh và xử lý cảnh báo 409
  function preview(items: DraftItem[], names: MealItemDisplay[], shared?: string[]) {
    if (!day) return;
    const photo_review_id = entry.mealLog?.photo_review_id ?? undefined;
    void meal.run(async () => {
      const created = await meal.write(
        confirm_unusual => meal.createDraft({
          day, items, client_id: entry.id, photo_review_id,
          share_corrections: !!shared, photo_item_ids: shared, confirm_unusual,
        }),
        names,
      );
      if (created) setDraft(created);
    });
  }

  // nnkienn: xác nhận lưu bữa trên cùng mã bản nháp để không ghi trùng
  function confirmMeal(target: Meal) {
    void meal.run(async () => {
      const saved = await meal.write(
        flag => meal.confirm(target.id, flag),
        target.items.map(item => ({ name: item.food.name, amount: item.amount, unit: t.journal.units[item.food.unit] })),
      );
      if (!saved) {
        await meal.remove(target.id);
        setDraft(undefined);
        return;
      }
      setDraft(undefined);
      setSavedMeal(saved);
    });
  }

  // nnkienn: lưu số cân đọc từ ảnh mặt cân, hỏi lại nếu vượt ngưỡng 409
  async function saveWeight(confirmedPrevious?: WeighIn) {
    const kg = weightInput(weightValue);
    if (!day || kg == null || savingWeight) return;
    setSavingWeight(true);
    setWeightError("");
    try {
      const response = await browserApi.PUT("/weight-logs/{day}", {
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
      setWeightError(errorText(failure, t.error, t.offline));
    } finally {
      setSavingWeight(false);
    }
  }

  if (savedMeal) {
    return <div className="fit-coach-message">
      <p>{t.coach.photoSaved} ({number.format(savedMeal.calories)} {t.plan.calorieUnit})</p>
    </div>;
  }
  if (savedWeight != null) {
    return <div className="fit-coach-message">
      <p>{t.coach.photoSaved} ({number.format(savedWeight)} {t.journal.kg})</p>
    </div>;
  }
  if (dismissed) {
    return <div className="fit-coach-message"><p>{t.journal.cancel}.</p></div>;
  }

  if (draft) {
    return <div className="fit-coach-photo-card flow">
      {meal.confirmation}
      {meal.error && <Notice status="alert">{meal.error}</Notice>}
      <p><strong>{t.journal.preview}</strong> · {number.format(draft.calories)} {t.plan.calorieUnit}</p>
      <ul className="fit-coach-meals">
        {draft.items.map((item, idx) => {
          const info = mealItemNutrition(item, t, locale);
          return <li key={idx} className="fit-coach-meal-item">
            <div className="fit-coach-meal-row">
              <strong>{item.food.name}</strong>
              <span>{info.energy}</span>
            </div>
            <small>{number.format(item.amount)} {t.journal.units[item.food.unit]}{info.macros ? ` · ${info.macros}` : ""}</small>
          </li>;
        })}
      </ul>
      <div className="actions">
        <button type="button" className="button" disabled={meal.busy} onClick={() => confirmMeal(draft)}>
          {t.journal.confirmMeal}
        </button>
        <button type="button" className="secondary" disabled={meal.busy} onClick={() => {
          void meal.run(async () => { await meal.remove(draft.id); setDraft(undefined); });
        }}>{t.journal.cancel}</button>
      </div>
    </div>;
  }

  if (entry.kind === "meal" && entry.mealLog) {
    if (entry.mealLog.photo_scene && entry.mealLog.photo_scene !== "food") {
      return <div className="fit-coach-message">
        <p>{t.nutrition.photo.scenes[entry.mealLog.photo_scene]}</p>
      </div>;
    }
    return <div className="fit-coach-photo-card flow">
      {meal.confirmation}
      {meal.error && <Notice status="alert">{meal.error}</Notice>}
      <MealRecognition suggestions={entry.mealLog.suggestions} busy={meal.busy}
        photoReviewId={entry.mealLog.photo_review_id ?? undefined} onPreview={preview} />
    </div>;
  }

  if (entry.kind === "label" && entry.labelReading) {
    return <div className="fit-coach-photo-card flow">
      {meal.confirmation}
      {meal.error && <Notice status="alert">{meal.error}</Notice>}
      <ManualMeal busy={meal.busy} reading={entry.labelReading} onPreview={preview}
        onBack={() => setDismissed(true)} />
    </div>;
  }

  if (entry.kind === "scale") {
    const valid = weightInput(weightValue) != null;
    if (entry.weightReading?.weight_kg == null && !weightValue) {
      return <div className="fit-coach-message"><p>{t.weightPhoto.invalid}</p></div>;
    }
    return <div className="fit-coach-photo-card flow">
      <p><strong>{t.weightPhoto.review}</strong></p>
      {weightError && <Notice status="alert">{weightError}</Notice>}
      <label>{t.journal.weight} ({t.journal.kg})
        <input type="text" inputMode="decimal" value={weightValue} disabled={savingWeight}
          onChange={event => { setWeightValue(event.target.value); setWeightConfirm(undefined); }} />
      </label>
      {weightConfirm && <Notice status="alert">
        {t.journal.weightConfirm
          .replace("{weight}", number.format(weightConfirm.weight_kg))
          .replace("{newWeight}", number.format(Number(weightInput(weightValue) ?? weightValue)))}
      </Notice>}
      <div className="actions">
        <button type="button" className="button" disabled={savingWeight || !valid}
          onClick={() => void saveWeight(weightConfirm)}>
          {weightConfirm ? t.coach.confirmAction : t.journal.saveWeight}
        </button>
        <button type="button" className="secondary" disabled={savingWeight}
          onClick={() => setDismissed(true)}>{t.journal.cancel}</button>
      </div>
    </div>;
  }

  return null;
}
