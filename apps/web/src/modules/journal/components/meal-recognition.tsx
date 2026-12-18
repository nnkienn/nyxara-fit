"use client";

import { useId, useState } from "react";
import { apiData, photoRange, recognizedItem, type DishServing, type DraftItem, type MealItemDisplay, type MealSuggestion, type components } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { NavIcon, Notice } from "@/components/layout/shell";
import { useFitCopy } from "@/i18n/copy";
import { DishPicker, OtherDish } from "./dish-picker";
import { ManualMeal } from "./manual-meal";
import { PortionField } from "./portion-field";
import { QuantityStepper, ServingOptions, ServingSummary } from "./dish-serving-ui";

type Choice = Parameters<typeof recognizedItem>[0];

// nnkienn: chọn khẩu phần ban đầu dựa trên size/default_size do backend cung cấp
function initialPortion(item: MealSuggestion): DishServing | undefined {
  const portions = item.portions ?? [];
  if (!portions.length) return undefined;
  const preferredSize = item.size ?? item.default_size;
  return portions.find(part => part.size === preferredSize && (!item.unit || part.unit === item.unit))
    ?? portions.find(part => part.size === item.default_size)
    ?? portions[0];
}

// nnkienn: cho đổi món, chỉnh khẩu phần trực quan và xem trước bữa ăn ngay trong cùng thẻ
export function MealRecognition({ suggestions, busy, onPreview, photoReviewId }: {
  suggestions: MealSuggestion[]; busy: boolean; onPreview: (items: DraftItem[], names: MealItemDisplay[], sharedItems?: string[]) => void;
  photoReviewId?: string;
}) {
  const { t, locale } = useFitCopy();
  const copy = t.journal;
  const [share, setShare] = useState(false);
  const [adjustingIndex, setAdjustingIndex] = useState<number>();
  const [switchingIndex, setSwitchingIndex] = useState<number>();
  const [error, setError] = useState("");
  const [choices, setChoices] = useState<Choice[]>(() => suggestions.map(item => ({
    suggestion: item,
    id: item.food_id ?? "",
    amount: String(item.initial_amount ?? ""),
    portion: initialPortion(item),
  })));

  const adjusting = adjustingIndex !== undefined;

  // nnkienn: đổi đúng lựa chọn đang xem, giữ các món còn lại trong cùng bữa
  function choose(index: number, values: Partial<Choice>) {
    setChoices(current => current.map((item, position) => position === index ? { ...item, ...values } : item));
  }

  // nnkienn: áp thay đổi vào đúng món và chỉ hiện số mới khi máy chủ trả kết quả
  async function revise(index: number, selection: components["schemas"]["DishSelection"]) {
    const photo = choices[index]?.suggestion.photo;
    if (!photoReviewId || !photo || adjusting || busy) return;
    setAdjustingIndex(index);
    setError("");
    try {
      const suggestion = apiData(await browserApi.POST("/meals/log/photo/portion", {
        body: { photo_review_id: photoReviewId, photo_item_id: photo.item_id, selection },
      }));
      choose(index, {
        suggestion,
        dish: undefined,
        picked: undefined,
        amount: String(suggestion.photo?.selection?.quantity ?? selection.quantity),
      });
      setSwitchingIndex(current => current === index ? undefined : current);
    } catch (failure) {
      setError(errorText(failure, t.error, t.offline));
    } finally {
      setAdjustingIndex(undefined);
    }
  }

  const kept = choices.filter(choice => !choice.skipped);
  const skippedCount = choices.length - kept.length;
  const selected = kept.map(choice => {
    const { recipe_id, name } = choice.suggestion;
    if (!recipe_id) return recognizedItem(choice, t.plan.gram);
    const quantity = Number(choice.amount.replace(",", "."));
    if (!(quantity > 0 && quantity <= 20)) return;
    return {
      item: { source: "recipe" as const, recipe_id, quantity },
      display: { name, amount: quantity, unit: copy.units.serving },
    };
  });
  const ready = kept.length > 0 && selected.every(entry => entry !== undefined);

  if (!kept.length) {
    return <div className="fit-empty-card flow">
      <p className="muted">{suggestions.length ? t.nutrition.allSkipped : copy.noSuggestions}</p>
      {skippedCount > 0 && <button type="button" className="secondary" disabled={busy}
        onClick={() => setChoices(current => current.map(item => ({ ...item, skipped: false })))}>
        {t.nutrition.restoreSkipped}
      </button>}
    </div>;
  }

  return <div className="fit-rec-stack flow">
    {error && <Notice status="alert">{error}</Notice>}

    {choices.map((choice, index) => {
      const { suggestion: item, dish, portion, amount, id, picked, skipped } = choice;
      if (skipped) return null;
      const portions = dish?.portions ?? item.portions ?? [];
      const other = item.item_kind === "unmatched";
      const defaultSize = item.default_size ?? "medium";
      const photo = item.photo;
      const range = photoRange(item, t, locale);
      const isSwitching = switchingIndex === index;
      const isUpdating = adjustingIndex === index;
      const itemTitle = picked?.display.name ?? dish?.name_vi ?? item.name;
      const canSwitch = !item.recipe_id;

      return <article className="fit-rec-card" key={index} aria-busy={isUpdating || undefined}>
        <header className="fit-rec-head">
          <div className="fit-rec-title">
            <h3>{itemTitle}</h3>
            {photo && item.dish_id && !isSwitching && !picked && (
              <span className="fit-rec-status">
                {isUpdating ? t.nutrition.updatingPortion : t.nutrition.photo.ready}
              </span>
            )}
          </div>
          <div className="fit-rec-head-actions">
            {canSwitch && <button type="button" className="fit-inline-action" disabled={busy || adjusting}
              aria-expanded={isSwitching}
              onClick={() => setSwitchingIndex(current => current === index ? undefined : index)}>
              <NavIcon name={isSwitching ? "close" : "edit"} />
              <span>{isSwitching ? t.nutrition.keepDish : t.nutrition.changeDish}</span>
            </button>}
            <button type="button" className="fit-rec-skip-btn" disabled={busy || adjusting}
              aria-label={t.nutrition.skipDish} title={t.nutrition.skipDish}
              onClick={() => {
                setSwitchingIndex(current => current === index ? undefined : current);
                choose(index, { skipped: true });
              }}>
              <NavIcon name="trash" />
            </button>
          </div>
        </header>

        {/* nnkienn: bảng đổi món mở ngay trong thẻ khi AI nhận nhầm hoặc người dùng muốn chọn món khác */}
        {isSwitching && <div className="fit-rec-switcher flow">
          <p className="muted fit-rec-switcher-hint">{t.nutrition.photo.wrongDish}</p>
          {!!item.alternatives?.length && <div className="fit-rec-alt-group" role="group" aria-label={t.nutrition.alternatives}>
            {item.alternatives.map(option => <button key={option.id} type="button" className="fit-chip-btn"
              disabled={busy || adjusting}
              aria-pressed={dish?.id === option.id || item.dish_id === option.id}
              onClick={() => {
                if (photo) {
                  void revise(index, { dish_id: option.id, size: defaultSize, quantity: item.quantity ?? 1, portion_factor: 1 });
                } else {
                  const defaultPart = option.portions[option.default_portion_index ?? 0] ?? option.portions[0];
                  choose(index, {
                    dish: option, portion: defaultPart, picked: undefined,
                    amount: other && !dish ? String(item.quantity ?? 1) : (amount || "1"),
                  });
                  setSwitchingIndex(undefined);
                }
              }}>
              {option.name_vi}
            </button>)}
          </div>}
          {photo ? <OtherDish name="" busy={busy || adjusting}
            photo={photoReviewId ? { photo_review_id: photoReviewId, photo_item_id: photo.item_id } : undefined}
            onStart={() => choose(index, { id: "" })}
            onDish={newId => void revise(index, { dish_id: newId, size: defaultSize, quantity: item.quantity ?? 1, portion_factor: 1 })}
            onPick={(pickedItem, display) => {
              choose(index, { picked: { item: pickedItem, display } });
              setSwitchingIndex(undefined);
            }} /> : <TextDishSwitcher busy={busy || adjusting} onPick={(pickedItem, display) => {
              choose(index, { picked: { item: pickedItem, display } });
              setSwitchingIndex(undefined);
            }} />}
        </div>}

        {!isSwitching && <>
          {range && !picked && <div className="fit-rec-range" aria-live="polite">
            <span className="fit-rec-range-text">{range}</span>
            {isUpdating && <span className="fit-rec-updating">{t.nutrition.updatingPortion}</span>}
          </div>}

          {photo?.question && !picked && <p className="fit-rec-question">{t.nutrition.photo.questions[photo.question]}</p>}

          {/* nnkienn: ảnh chưa chốt món: đưa danh sách ứng viên 1 chạm lên đầu */}
          {photo && other && !picked && !!item.alternatives?.length && <>
            <p className="fit-photo-next">{t.nutrition.photo.tap}</p>
            <div className="fit-rec-alt-cards" role="group" aria-label={t.nutrition.alternatives}>
              {item.alternatives.map(option => <button className="fit-rec-alt-card" key={option.id} type="button"
                disabled={busy || adjusting}
                onClick={() => void revise(index, {
                  dish_id: option.id, size: defaultSize, quantity: item.quantity ?? 1, portion_factor: 1,
                })}>
                <span>{t.nutrition.photo.yes.replace("{name}", option.name_vi)}</span>
                <NavIcon name="forward" />
              </button>)}
            </div>
          </>}

          {/* nnkienn: nhập chữ có món thay thế gợi ý */}
          {!photo && !picked && !!item.alternatives?.length && <div className="fit-rec-alt-group" role="group" aria-label={t.nutrition.alternatives}>
            <button className="fit-chip-btn" type="button" aria-pressed={!dish} disabled={busy || adjusting}
              onClick={() => choose(index, {
                dish: undefined,
                portion: initialPortion(item),
                amount: other ? String(item.amount_g ?? "") : (amount || "1"),
              })}>{item.name}</button>
            {item.alternatives.map(option => <button className="fit-chip-btn" key={option.id} type="button"
              aria-pressed={dish?.id === option.id} disabled={busy || adjusting}
              onClick={() => {
                const defaultPart = option.portions[option.default_portion_index ?? 0] ?? option.portions[0];
                choose(index, {
                  dish: option, portion: defaultPart, picked: undefined,
                  amount: other && !dish ? String(item.quantity ?? 1) : (amount || "1"),
                });
              }}>{option.name_vi}</button>)}
          </div>}

          {/* nnkienn: nội dung chỉnh khẩu phần theo đúng loại nguồn món */}
          {picked ? <div className="fit-rec-picked">
            <div>
              <strong>{picked.display.name}</strong>
              {picked.display.amount != null && <small>{picked.display.amount} {picked.display.unit}</small>}
            </div>
            <button className="fit-inline-action" type="button" disabled={busy || adjusting}
              onClick={() => choose(index, { picked: undefined })}>
              <NavIcon name="edit" /><span>{copy.edit}</span>
            </button>
          </div> : item.recipe_id ? <QuantityStepper label={t.recipes.quantity} value={amount} max={20}
            disabled={busy || adjusting} onChange={next => choose(index, { amount: next })} />
            : photo && item.dish_id ? <PhotoPortionControls key={item.dish_id} item={item}
              quantity={amount} disabled={busy || adjusting}
              onQuantity={next => choose(index, { amount: next })}
              onChange={selection => void revise(index, selection)} />
              : dish || item.dish_id ? <div className="flow">
                {portion && <ServingSummary serving={portion} />}
                <ServingOptions portions={portions} selected={portion} disabled={busy || adjusting}
                  name={`part-${index}`} onSelect={nextPart => choose(index, { portion: nextPart })} />
                <QuantityStepper label={t.nutrition.servingCount} value={amount} disabled={busy || adjusting}
                  onChange={next => choose(index, { amount: next })} />
                {portions.length > 0 && <p className="muted fit-dish-source">{t.nutrition.catalogSource}</p>}
              </div> : <div className="flow">
                {other && !photo && !!item.candidates?.length && <fieldset className="fit-dish-section">
                  <legend>{copy.selectFood}</legend>
                  <div className="fit-candidate-list">
                    {item.candidates.map(candidate => {
                      const active = id === candidate.id;
                      return <label className="fit-candidate-option" key={candidate.id} data-selected={active || undefined}>
                        <input className="sr-only" type="radio" name={`food-${index}`} checked={active}
                          disabled={busy || adjusting} onChange={() => choose(index, { id: candidate.id })} />
                        <span className="fit-serving-radio" aria-hidden="true">{active && <NavIcon name="check" />}</span>
                        <span>{candidate.label.name}</span>
                      </label>;
                    })}
                  </div>
                </fieldset>}
                {item.portion_text && <p className="muted fit-rec-note">{item.portion_text}</p>}
                {id && <PortionField label={`${copy.amount} (${t.plan.gram})`} unit={t.plan.gram} base={item.amount_g ?? 100}
                  value={amount} onChange={next => choose(index, { amount: next })} disabled={busy || adjusting} />}
              </div>}

          {/* nnkienn: món chưa khớp kho vẫn cho tìm hoặc nhập nhãn trực tiếp */}
          {other && !dish && !picked && (photo ? (item.alternatives?.length ? <details className="fit-dish-disclosure">
            <summary>
              <span>{t.nutrition.search}</span>
              <NavIcon name="chevronDown" />
            </summary>
            <div className="fit-dish-disclosure-body flow">
              <p className="muted fit-rec-note">{t.nutrition.photo.miss}</p>
              <OtherDish name="" busy={busy || adjusting}
                photo={photoReviewId ? { photo_review_id: photoReviewId, photo_item_id: photo.item_id } : undefined}
                onStart={() => choose(index, { id: "" })}
                onDish={newId => void revise(index, { dish_id: newId, size: defaultSize, quantity: item.quantity ?? 1, portion_factor: 1 })}
                onPick={(pickedItem, display) => choose(index, { picked: { item: pickedItem, display } })} />
            </div>
          </details> : <OtherDish name={item.name} busy={busy || adjusting}
            photo={photoReviewId ? { photo_review_id: photoReviewId, photo_item_id: photo.item_id } : undefined}
            onStart={() => choose(index, { id: "" })}
            onDish={newId => void revise(index, { dish_id: newId, size: defaultSize, quantity: item.quantity ?? 1, portion_factor: 1 })}
            onPick={(pickedItem, display) => choose(index, { picked: { item: pickedItem, display } })} />)
            : <details className="fit-dish-disclosure" open={!item.candidates?.length}>
              <summary>
                <span>{t.nutrition.manualOrEstimate}</span>
                <NavIcon name="chevronDown" />
              </summary>
              <div className="fit-dish-disclosure-body flow">
                <OtherDish name={item.name} busy={busy || adjusting}
                  onStart={() => choose(index, { id: "" })}
                  onPick={(pickedItem, display) => choose(index, { picked: { item: pickedItem, display } })} />
              </div>
            </details>)}
        </>}
      </article>;
    })}

    {skippedCount > 0 && <div className="fit-rec-skipped-bar">
      <span className="muted">{t.nutrition.skippedCount.replace("{count}", String(skippedCount))}</span>
      <button type="button" className="fit-inline-action" disabled={busy || adjusting}
        onClick={() => setChoices(current => current.map(item => ({ ...item, skipped: false })))}>
        {t.nutrition.restoreSkipped}
      </button>
    </div>}

    {photoReviewId && ready && <label className="fit-option-chip fit-share-check" data-selected={share || undefined}>
      <input className="sr-only" type="checkbox" checked={share} disabled={busy || adjusting}
        onChange={event => setShare(event.target.checked)} />
      <span className="fit-option-check" aria-hidden="true">{share && <NavIcon name="check" />}</span>
      <span>{t.feedback.corrections}</span>
    </label>}

    <div className="fit-meal-sticky-actions fit-rec-footer">
      {!ready && <p className="muted fit-rec-footer-hint">{t.nutrition.selectToContinue}</p>}
      <button type="button" className="button" disabled={!ready || busy || adjusting} onClick={() => {
        if (ready && selected.every(entry => entry !== undefined)) {
          onPreview(
            selected.map(entry => entry.item),
            selected.map(entry => entry.display),
            share ? kept.map(choice => choice.suggestion.photo!.item_id) : undefined,
          );
        }
      }}>
        <NavIcon name="check" />
        {copy.preview}
      </button>
    </div>
  </div>;
}

// nnkienn: chọn cỡ khẩu phần, tùy chọn thêm và lượng gram ngay gọn gàng trong một lưới rõ trạng thái
function PhotoPortionControls({ item, quantity, disabled, onQuantity, onChange }: {
  item: MealSuggestion;
  quantity: string;
  disabled: boolean;
  onQuantity: (value: string) => void;
  onChange: (selection: components["schemas"]["DishSelection"]) => void;
}) {
  const { t, locale } = useFitCopy();
  const gramsId = useId();
  const [grams, setGrams] = useState(() => item.photo?.selection?.grams != null ? String(item.photo.selection.grams) : "");
  const { selection, factors, options } = item.photo ?? {};
  const dishId = item.dish_id;
  if (!dishId) return null;

  const parsedCount = Number(quantity.replace(",", "."));
  const validCount = parsedCount > 0 && parsedCount <= 100;
  const activeFactor = selection?.grams == null ? (selection?.portion_factor ?? 1) : undefined;
  const selectedOptions = selection?.options ?? [];
  const base = { dish_id: dishId, size: item.default_size ?? "medium", options: selectedOptions };
  const n = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const parsedGrams = Number(grams.replace(",", "."));
  const validGrams = parsedGrams > 0 && parsedGrams <= 3000;
  const quantityDirty = validCount && selection?.quantity != null && Math.abs(parsedCount - selection.quantity) > 0.001;

  function commitQuantity(nextQty: number) {
    if (!(nextQty > 0 && nextQty <= 100)) return;
    onChange({ ...base, quantity: nextQty, portion_factor: selection?.portion_factor ?? 1 });
  }

  return <div className="fit-photo-controls flow">
    {/* nnkienn: lưới chọn nhanh mức phần chuẩn (3 cột gọn, thấy ngay mức đang chọn) */}
    {!!factors?.length && <div className="fit-photo-section">
      <span className="fit-photo-section-label">{t.nutrition.standardPortion}</span>
      <div className="fit-factor-grid" role="group" aria-label={t.nutrition.size}>
        {factors.map(factor => {
          const active = activeFactor === factor;
          return <button key={factor} type="button" className="fit-chip-btn"
            aria-pressed={active} disabled={disabled || !validCount}
            onClick={() => onChange({ ...base, quantity: validCount ? parsedCount : 1, portion_factor: factor })}>
            {active && <NavIcon name="check" />}
            <span>{t.nutrition.photo.factorShort.replace("{factor}", n.format(factor))}</span>
          </button>;
        })}
      </div>
    </div>}

    {/* nnkienn: nhóm tùy chọn thêm/bớt (ví dụ Thêm trứng chiên) tách riêng khỏi mức khẩu phần */}
    {!!options?.length && <div className="fit-photo-section">
      <span className="fit-photo-section-label">{t.nutrition.photo.extras}</span>
      <div className="fit-option-chips" role="group" aria-label={t.nutrition.options}>
        {options.map(option => {
          const active = selectedOptions.includes(option.id);
          return <button type="button" key={option.id} className="fit-option-chip"
            aria-pressed={active} data-selected={active || undefined} disabled={disabled || !validCount}
            onClick={() => onChange({
              ...base,
              ...(selection?.grams != null
                ? { quantity: 1, grams: selection.grams }
                : { quantity: validCount ? parsedCount : 1, portion_factor: selection?.portion_factor ?? 1 }),
              options: active ? selectedOptions.filter(id => id !== option.id) : [...selectedOptions, option.id],
            })}>
            <span className="fit-option-check" aria-hidden="true">{active && <NavIcon name="check" />}</span>
            <span>{option.name}</span>
          </button>;
        })}
      </div>
    </div>}

    {/* nnkienn: số lượng phần và tùy chọn nhập gram chính xác xếp gọn, không chiếm hết màn hình */}
    <div className="fit-photo-section fit-photo-qty-wrap">
      <QuantityStepper label={t.nutrition.servingCount} value={quantity} disabled={disabled}
        showPresets={false}
        onChange={onQuantity}
        onStepCommit={commitQuantity} />
      {quantityDirty && <button type="button" className="secondary fit-apply-inline" disabled={disabled}
        onClick={() => commitQuantity(parsedCount)}>
        {t.nutrition.applyGrams}
      </button>}
    </div>

    <div className="fit-photo-section">
      <label className="fit-photo-section-label" htmlFor={gramsId}>
        {t.nutrition.customGrams} ({t.plan.gram})
      </label>
      <div className="fit-grams-row" data-active={selection?.grams != null || undefined}>
        <input id={gramsId} type="number" inputMode="decimal" min=".01" max="3000" step="any"
          placeholder={item.amount_g ? String(item.amount_g) : ""}
          value={grams} disabled={disabled}
          onChange={event => setGrams(event.currentTarget.value)}
          onKeyDown={event => {
            if (event.key === "Enter" && validGrams) {
              event.preventDefault();
              onChange({ ...base, quantity: 1, grams: parsedGrams });
            }
          }} />
        <button type="button" className="secondary fit-grams-apply" disabled={disabled || !validGrams}
          onClick={() => onChange({ ...base, quantity: 1, grams: parsedGrams })}>
          {t.nutrition.applyGrams}
        </button>
      </div>
    </div>
  </div>;
}

// nnkienn: cho phép đổi món nhận từ chữ sang món trong kho, ước tính AI hoặc nhập theo nhãn
function TextDishSwitcher({ busy, onPick }: {
  busy: boolean;
  onPick: (item: DraftItem, display: MealItemDisplay) => void;
}) {
  const [manualName, setManualName] = useState<string>();
  return <div className="flow">
    {!manualName ? <DishPicker busy={busy} onPick={onPick} onManual={setManualName} />
      : <ManualMeal inMeal busy={busy} suggestedName={manualName}
        onBack={() => setManualName(undefined)}
        onPreview={([item], [display]) => onPick(item, display)} />}
  </div>;
}
