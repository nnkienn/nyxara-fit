import { useState } from "react";
import { QuotaNotice } from "@/modules/home/components/home-settings";
import { RefreshControl, ScrollView, View } from "react-native";
import Svg, { Circle, Path, Polyline } from "react-native-svg";
import { Text, TextInput } from "@/components/ui/typography";
import { formatPlanDate, mealArt, mealItemNutrition, servingText, shiftCalendarDay, weightInput } from "@nyxara-fit/shared";
import { nativeApi } from "@/client/api";
import { ButtonSurface,Button,Icon,Notice,Screen } from "@/components/ui/primitives";
import { FitTabBar } from "@/components/navigation/fit-tab-bar";
import { FitTopBar } from "@/components/navigation/fit-top-bar";
import { FitMascotIdle } from "@/modules/health/components/fit-mascot-activity";
import { JournalCamera } from "../components/journal-camera";
import { NutritionMeter,NutritionSkeleton,NutritionSummary } from "../components/nutrition-summary";

import { type Meal, type MealType, type useJournal } from "../hooks/use-journal";
import { JournalSheet } from "./journal-sheet";
import { SaveMealRecipe } from "./recipes";
import { MealEntrySheet } from "./meal-entry-sheet";
import { OfflineMeals } from "./offline-meals";
import { HabitTreeStrip } from "@/modules/home/components/habit-tree";

// nnkienn: hiển thị nhật ký theo ngày và mở biểu mẫu theo mục
export function StandardJournal({ model }: { model: ReturnType<typeof useJournal> }) {
  const {
    copy, t, weights, day, section, composer, meals, setError, setCamera, setMealType, setComposer, ui, openMeal,
    busy, number, setOpenMeal, theme, time, grams, editingMeal, styles, setEditingMeal, savePortions, confirmRemove,
    refreshing, refreshDay, dialog, top, today, draft, selectDay, days, locale, weekday, entry, loadError, load,
    setSection, water, error, message, undoable, undo, mealType, closeComposer, camera, recognizePhoto, openCamera,
    mealLimit, setMealLimit, saveWater,
    setEditingWater, setWaterAmount, waterAmount, editingWater, waterLimit, setWaterLimit, weightFromPhoto,
    weightAmount, editWeight, weightConfirmation, saveWeight, weightHistory, setWeightHistory,
    pending, repeat, rescue, rescueIndex, setRescueIndex, dismissRescue, setDishSeed, offline, setFoods,
  } = model;
  const sections = [["meal", copy.meals], ["water", t.dashboard.water]] as const;
  const choices = rescue?.suggestions ?? [];
  const suggested = !offline && day === today && rescue?.show && rescue.day === day
    ? choices[rescueIndex % choices.length] : undefined;
  const latest = weights?.[0];
  const mealSheet = !!day && section === "meal" && composer === "meal";
  const kg = weightInput(weightAmount);
  const weightSheet = !!day && composer === "weight";
  const mealSlots = meals?.meal_slots ?? [];
  const [expandedSlots, setExpandedSlots] = useState<Record<string, boolean>>({});
  const [showAllWeights, setShowAllWeights] = useState(false);
  const mealPreviewLimit = 3;
  const weightPreviewLimit = 5;

  // nnkienn: mở cùng biểu mẫu ghi bữa và chuyển loại bữa được chọn cho API
  function openMealComposer(type?: MealType, seed?: Parameters<typeof setDishSeed>[0]) {
    setError("");
    setDishSeed(seed);
    setFoods(undefined);
    setCamera(undefined);
    setMealType(type);
    setComposer("meal");
  }

  // nnkienn: minh họa nhỏ cho từng khung bữa từ bộ tranh dùng chung của dự án
  function mealSlotArt(type: MealType | null) {
    const tint = type === "breakfast" ? theme.carbs : type === "lunch" ? theme.energy
      : type === "dinner" ? theme.fat : type === "snack" ? theme.protein : theme.muted;
    return <View style={{
      width: 46, height: 46, borderRadius: 15, alignItems: "center", justifyContent: "center",
      backgroundColor: tint + "24",
    }}>
      {type ? <Svg width={34} height={31} viewBox="0 0 64 58" accessible={false}>
        {mealArt[type].map(([fill, d]) => <Path key={d} fill={fill} d={d} />)}
      </Svg> : <Icon name="plate" color={theme.text} />}
    </View>;
  }

  // nnkienn: giữ thao tác xem, sửa và xóa của từng bữa trong nhóm do API trả
  function renderMeal(meal: Meal) {
    const names = meal.items.map(item => item.food.name).join(", ");
    const expanded = openMeal === meal.id || editingMeal?.id === meal.id;
    const single = meal.items.length === 1 ? meal.items[0] : undefined;
    const singleInfo = single ? mealItemNutrition(single, t, locale) : undefined;
    const singleRange = single?.estimate_error?.min_kcal != null
      && single.estimate_error?.max_kcal != null
      && single.estimate_error.min_kcal !== single.estimate_error.max_kcal;
    return <View key={meal.id} style={ui.record}>
      <ButtonSurface accessibilityState={{ expanded }} disabled={busy}
        accessibilityLabel={`${names}, ${number.format(meal.calories)} ${t.plan.calorieUnit}`}
        onPress={() => {
          if (editingMeal?.id === meal.id) return;
          setOpenMeal(current => current === meal.id ? undefined : meal.id);
        }} style={ui.mealRow}>
        <View style={{ flex: 1, gap: 4 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text style={[ui.mealName, { flexShrink: 1 }]} numberOfLines={2}>{names}</Text>
            {meal.is_favorite && <Icon name="heart" size={14} color={theme.primary} />}
          </View>
          <View style={ui.chips}>
            <Text style={ui.label}>{time.format(new Date(meal.created_at))}</Text>
            {single && <Text style={ui.label}>· {number.format(single.amount)} {copy.units[single.food.unit]}</Text>}
            {single && singleInfo && <Text style={ui.label}>· {single.food.recipe_id ? t.recipes.title : singleInfo.source}</Text>}
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            {([["protein_g", theme.protein, t.plan.protein], ["carb_g", theme.carbs, copy.carbsShort], ["fat_g", theme.fat, copy.fatShort]] as const)
              .map(([key, color, label]) => meal.macros?.[key] == null ? null
                : <View key={key} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} />
                  <Text style={{ color: theme.muted, fontSize: 12.5, fontWeight: "600" }}>
                    {label} {grams.format(meal.macros[key])} {t.plan.gram}
                  </Text>
                </View>)}
          </View>
        </View>
        <View style={{ alignItems: "flex-end", marginRight: 2 }}>
          <Text style={ui.mealKcal}>{number.format(meal.calories)}</Text>
          <Text style={ui.label}>{t.plan.calorieUnit}</Text>
        </View>
        <Icon name="chevronDown" size={17} color={theme.muted}
          style={{ transform: [{ rotate: expanded ? "180deg" : "0deg" }] }} />
      </ButtonSurface>
      {editingMeal?.id === meal.id ? <View style={[ui.form, { borderRadius: 14, borderWidth: 1, borderColor: theme.border }]}>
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
      </View> : expanded && <View style={{ gap: 10, paddingTop: 4 }}>
        {single && singleRange && singleInfo && <Text style={ui.label}>{singleInfo.energy}</Text>}
        {!single && <View style={{ paddingHorizontal: 12, paddingVertical: 4, borderRadius: 14, backgroundColor: theme.background }}>
          {meal.items.map((item, index) => {
            const nutrition = mealItemNutrition(item, t, locale);
            return <View key={index} style={[
              { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingVertical: 8 },
              index > 0 && { borderTopWidth: 1, borderTopColor: theme.border },
            ]}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[styles.body, { fontSize: 14.5, fontWeight: "600" }]}>{item.food.name}</Text>
                <Text style={ui.label}>{number.format(item.amount)} {copy.units[item.food.unit]} · {item.food.recipe_id ? t.recipes.title : nutrition.source}</Text>
              </View>
              <Text style={{ color: theme.text, fontSize: 14.5, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{nutrition.energy}</Text>
            </View>;
          })}
        </View>}
        {!offline && model.profileId && undoable?.id !== meal.id && <SaveMealRecipe profile={model.profileId} meal={meal} />}
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <ButtonSurface accessibilityRole="button" disabled={busy || !!draft || !!pending}
            onPress={() => repeat(meal, today)}
            style={{
              flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
              minHeight: 44, paddingHorizontal: 16, borderRadius: 999, backgroundColor: theme.accent,
            }}>
            <Icon name="history" size={16} color={theme.accentText} />
            <Text style={{ color: theme.accentText, fontSize: 14, fontWeight: "700" }}>{t.nutrition.repeat}</Text>
          </ButtonSurface>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            {!offline && <ButtonSurface accessibilityRole="button" accessibilityState={{ selected: meal.is_favorite }}
              accessibilityLabel={meal.is_favorite ? t.nutrition.removeFavorite : t.nutrition.addFavorite}
              disabled={busy || refreshing} onPress={() => model.toggleFavorite(meal)}
              style={{
                width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center",
                backgroundColor: meal.is_favorite ? theme.accent : "transparent",
              }}>
              <Icon name="heart" size={18} color={meal.is_favorite ? theme.primary : theme.muted} />
            </ButtonSurface>}
            <ButtonSurface accessibilityRole="button" accessibilityLabel={copy.edit}
              disabled={busy}
              onPress={() => setEditingMeal({ id: meal.id, amounts: meal.items.map(item => String(item.amount)) })}
              style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" }}>
              <Icon name="edit" size={18} color={theme.muted} />
            </ButtonSurface>
            <ButtonSurface accessibilityRole="button" accessibilityLabel={copy.remove}
              disabled={busy}
              onPress={() => confirmRemove(() => nativeApi.DELETE("/meals/{meal_id}", {
                params: { path: { meal_id: meal.id } },
              }))}
              style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" }}>
              <Icon name="trash" size={18} color={theme.danger} />
            </ButtonSurface>
          </View>
        </View>
      </View>}
    </View>;
  }

  return <View style={{ flex: 1, backgroundColor: theme.background }}><Screen tabbed style={ui.screen}
    refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refreshDay} tintColor={theme.primary} colors={[theme.primary]} />}>
    {!mealSheet && !weightSheet && dialog}
    <View style={{ paddingTop: top }}><FitTopBar /></View>
    <View style={ui.row}>
      <Text accessibilityRole="header" style={styles.title}>{copy.title}</Text>
    </View>
    {day && today && <View style={[styles.panel, { padding: 12, gap: 10 }]}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <View style={{ flex: 1, flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <Text style={{ color: theme.text, fontSize: 15, fontWeight: "700" }}>{formatPlanDate(day, locale)}</Text>
          {day !== today && <ButtonSurface accessibilityRole="button" disabled={busy || refreshing || !!draft || !!pending}
            onPress={() => selectDay(today)}
            style={{
              minHeight: 34, paddingHorizontal: 10, borderRadius: 999,
              alignItems: "center", justifyContent: "center", backgroundColor: theme.accent,
            }}>
            <Text style={{ color: theme.accentText, fontSize: 12.5, fontWeight: "700" }}>{t.dashboard.today}</Text>
          </ButtonSurface>}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <ButtonSurface accessibilityLabel={copy.previousDay} disabled={busy || refreshing || !!draft || !!pending}
            onPress={() => selectDay(shiftCalendarDay(day, -1))}
            style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: theme.background }}>
            <Icon name="back" size={16} color={theme.text} />
          </ButtonSurface>
          <ButtonSurface accessibilityLabel={copy.nextDay} disabled={busy || refreshing || !!draft || !!pending || day === today}
            onPress={() => selectDay(shiftCalendarDay(day, 1))}
            style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: theme.background }}>
            <Icon name="forward" size={16} color={theme.text} />
          </ButtonSurface>
        </View>
      </View>
      <ScrollView ref={days} horizontal contentContainerStyle={ui.dayStrip}
        showsHorizontalScrollIndicator={false} onContentSizeChange={() => {
          if (day > shiftCalendarDay(today, -4)) days.current?.scrollToEnd({ animated: false });
        }}>
        {Array.from({ length: 7 }, (_, offset) => shiftCalendarDay(day <= shiftCalendarDay(today, -7) ? shiftCalendarDay(day, 3) : today, offset - 6)).map(value => {
          const selected = value === day;
          const isToday = value === today;
          const shortWeek = weekday.format(new Date(value + "T00:00:00Z")).replace(/^Thứ\s+/i, "T");
          return <ButtonSurface key={value} accessibilityLabel={formatPlanDate(value, locale)} accessibilityState={{ selected }}
            disabled={busy || refreshing || !!draft || !!pending} onPress={() => selectDay(value)}
            style={[ui.dayItem, isToday && !selected && ui.dayItemToday, selected && ui.dayItemActive]}
            pressedStyle={selected ? ui.dayItemActive : undefined}>
            <Text style={[ui.dayWeek, isToday && !selected && { color: theme.accentText }, selected && ui.dayTextActive]}>{shortWeek}</Text>
            <Text style={[ui.dayNumber, isToday && !selected && { color: theme.primaryStrong }, selected && ui.dayTextActive]}>{String(Number(value.slice(8)))}</Text>
          </ButtonSurface>;
        })}
      </ScrollView>
    </View>}
    {/* nnkienn: vườn nhỏ — chỉ ngày hôm nay mới chăm cây; tải lại khi số bữa, calo đã ăn hoặc nước thay đổi */}
    {day === today && meals && water && <HabitTreeStrip version={`${meals.total}:${meals.consumed_calories}:${water.total_ml}`} />}
    {draft && <Notice text={copy.discardMeal} />}
    {!entry && !meals && <NutritionSkeleton />}
    {!!loadError && <><Notice text={loadError} alert /><Button title={t.retry} onPress={() => load()} disabled={busy} variant="secondary" /></>}
    {meals && <NutritionSummary meals={meals} />}
    {model.underlogged && <Notice text={t.nutrition.possibly_underlogged} />}
    <OfflineMeals model={model} />
    {suggested && rescue?.window && <View style={[styles.panel, ui.card]}>
      <Text accessibilityRole="header" style={styles.header}>{t.nutrition.rescue}</Text>
      <Text style={styles.body}>{suggested.name_vi}</Text>
      <Text style={styles.muted}>{servingText(suggested.serving, t, locale)}</Text>
      <Button title={t.nutrition.dishDetails} disabled={busy || !!draft || !!pending}
        onPress={() => openMealComposer(rescue.window?.meal_type, { id: suggested.dish_id, serving: suggested.serving })} />
      {choices.length > 1 && <Button title={t.nutrition.otherDish} variant="secondary" disabled={busy || !!draft || !!pending}
        onPress={() => setRescueIndex(index => (index + 1) % choices.length)} />}
      <Button title={t.nutrition.hideToday} variant="secondary" disabled={busy || !!draft || !!pending} onPress={dismissRescue} />
    </View>}
    {day && <View style={ui.sections} accessibilityRole="tablist">
      {sections.map(([key, label]) => <ButtonSurface key={key} accessibilityRole="tab" accessibilityState={{ selected: key === section }}
        onPress={() => { setCamera(undefined); setSection(key); }} style={[ui.section, key === section && styles.controlSelected]} pressedStyle={styles.controlSelected}>
        <Text style={[ui.sectionText, key === section && ui.activeSectionText]}>{label}</Text>
        {key === "water" && water && <Text style={ui.waterText}>{number.format(water.total_ml)} {t.dashboard.milliliter}</Text>}
      </ButtonSurface>)}
    </View>}
    {busy && <Notice text={copy.working} />}
    {!!error && <Notice text={error} alert />}
    {!!message && <Notice text={message} />}
    {undoable && !offline && model.profileId && <SaveMealRecipe key={undoable.id} profile={model.profileId} meal={undoable} />}
    {undoable && <Button title={copy.undo} variant="secondary" disabled={busy} onPress={() => undo(undoable)} />}
    {day && section === "meal" && <View style={ui.card}>
      <View style={ui.row}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text accessibilityRole="header" style={styles.header}>{copy.meals}</Text>
          {meals && meals.total > 0 && <View style={{
            minWidth: 26, height: 26, paddingHorizontal: 8, borderRadius: 999,
            alignItems: "center", justifyContent: "center", backgroundColor: theme.accent,
          }}>
            <Text style={{ color: theme.accentText, fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] }}>
              {number.format(meals.total)}
            </Text>
          </View>}
        </View>
        <ButtonSurface accessibilityRole="button" accessibilityLabel={copy.logMeal}
          disabled={busy || refreshing || !!draft || !!pending} onPress={() => openMealComposer()}
          style={{
            flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
            minHeight: 44, paddingHorizontal: 14, borderRadius: 999, backgroundColor: theme.accent,
          }}>
          <Icon name="plus" size={17} color={theme.accentText} />
          <Text style={{ color: theme.accentText, fontSize: 14.5, fontWeight: "700" }}>{copy.logMeal}</Text>
        </ButtonSurface>
      </View>
      {mealSheet && <MealEntrySheet model={model} />}
      {meals?.meals.length === 0 && <View style={{
        flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 11,
        borderRadius: 18, backgroundColor: theme.soft, borderWidth: 1, borderColor: theme.accentOutline,
      }}>
        <FitMascotIdle size={44} />
        <Text style={[styles.body, { flex: 1, fontSize: 14.5, fontWeight: "600" }]}>{copy.mealsEmpty}</Text>
      </View>}
      {meals && mealSlots.map(slot => {
        const type = slot.meal_type;
        const name = type ? copy.mealTypes[type] : copy.unclassifiedMeals;
        const slotMeals = slot.meals;
        const logPrompt = copy.logMealType.replace("{meal}", name.toLowerCase());
        const locked = busy || refreshing || !!draft || !!pending;
        if (slotMeals.length === 0 && type) {
          return <ButtonSurface key={type} accessibilityRole="button" accessibilityLabel={logPrompt}
            disabled={locked} onPress={() => openMealComposer(type)}
            style={[styles.panel, { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 13 }]}>
            {mealSlotArt(type)}
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[styles.header, { fontSize: 16 }]}>{name}</Text>
              <Text style={ui.label}>{logPrompt}</Text>
            </View>
            <View style={{
              width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center",
              backgroundColor: theme.accent,
            }}>
              <Icon name="plus" size={18} color={theme.accentText} />
            </View>
          </ButtonSurface>;
        }
        const slotKey = type ?? "unclassified";
        const slotExpanded = !!expandedSlots[slotKey];
        const hiddenMeals = Math.max(0, slotMeals.length - mealPreviewLimit);
        const visibleSlotMeals = slotExpanded || hiddenMeals === 0 ? slotMeals : slotMeals.slice(0, mealPreviewLimit);
        return <View key={slotKey} style={[styles.panel, ui.card]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            {mealSlotArt(type)}
            <View style={{ flex: 1, gap: 2 }}>
              <Text accessibilityRole="header" style={[styles.header, { fontSize: 16.5 }]}>{name}</Text>
              {slot.count > 0 && <Text style={ui.calories}>{number.format(slot.calories)} <Text style={ui.label}>{t.plan.calorieUnit}</Text></Text>}
            </View>
            {type && <ButtonSurface accessibilityLabel={logPrompt}
              disabled={locked} onPress={() => openMealComposer(type)} style={[styles.iconButton, ui.mealAdd]}>
              <Icon name="plus" color={theme.accentText} />
            </ButtonSurface>}
          </View>
          {visibleSlotMeals.map(renderMeal)}
          {hiddenMeals > 0 && <ButtonSurface accessibilityRole="button" accessibilityState={{ expanded: slotExpanded }}
            onPress={() => setExpandedSlots(prev => ({ ...prev, [slotKey]: !prev[slotKey] }))}
            style={{
              flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
              minHeight: 44, borderTopWidth: 1, borderTopColor: theme.border, marginTop: 2, paddingTop: 6,
            }}>
            <Text style={{ color: theme.primaryStrong, fontSize: 14, fontWeight: "700" }}>
              {slotExpanded ? copy.showLess : copy.moreMeals.replace("{count}", number.format(hiddenMeals))}
            </Text>
            <Icon name="chevronDown" size={16} color={theme.primaryStrong}
              style={{ transform: [{ rotate: slotExpanded ? "180deg" : "0deg" }] }} />
          </ButtonSurface>}
        </View>;
      })}
      {meals && meals.total > mealLimit && mealLimit < 100 && <Button title={copy.more} disabled={busy} variant="secondary" onPress={() => setMealLimit(mealLimit + 10)} />}
    </View>}
    {water && (() => {
      const minWater = water.min_amount_ml ?? 1;
      const maxWater = water.max_amount_ml ?? 3000;
      const presets = water.presets_ml ?? [];
      return <View style={[styles.panel, ui.card, ui.waterCard]}>
      <Text accessibilityRole="header" style={styles.header}>{t.dashboard.water}</Text>
      <View style={ui.waterSummary}>
        <Text style={ui.waterNumber} accessibilityLiveRegion="polite">{number.format(water.total_ml)} <Text style={ui.waterText}>{t.dashboard.milliliter}</Text></Text>
        <Text style={ui.waterText}>{t.dashboard.waterGoal.replace("{amount}", number.format(water.goal_ml))}</Text>
        <NutritionMeter value={water.total_ml} goal={water.goal_ml} color={theme.water} />
        <Text style={ui.waterText}>{water.goal_reached
          ? t.dashboard.waterGoalReached
          : t.dashboard.waterRemaining.replace("{amount}", number.format(water.remaining_ml))}</Text>
      </View>
      {composer !== "water" && (presets.length > 0 ? <View style={ui.row}>
        {presets.map(preset => <Button key={preset}
          title={t.dashboard.waterQuickAmount.replace("{amount}", number.format(preset))}
          accessibilityLabel={t.dashboard.waterQuickAdd.replace("{amount}", number.format(preset))}
          variant={preset === water.glass_ml ? "water" : "secondary"} leadingIcon="plus"
          disabled={busy} onPress={() => saveWater(preset)} />)}
      </View> : <Button title={t.dashboard.waterQuickAmount.replace("{amount}", number.format(water.glass_ml))}
        accessibilityLabel={t.dashboard.waterQuickAdd.replace("{amount}", number.format(water.glass_ml))}
        variant="water" leadingIcon="plus" busy={busy} onPress={() => saveWater(water.glass_ml)} />)}
      {section === "meal" && <Button title={t.dashboard.waterHistory} variant="secondary" onPress={() => setSection("water")} />}
      {section === "water" && <>
      <Button title={composer === "water" ? copy.cancel : copy.customWater} disabled={busy} variant="secondary" onPress={() => {
        setComposer(composer === "water" ? undefined : "water"); setEditingWater(undefined); setWaterAmount("");
      }} />
      {composer === "water" && <View style={ui.form}>
        <Text style={styles.body}>{t.dashboard.waterAmount}</Text>
        <TextInput accessibilityLabel={t.dashboard.waterAmount} keyboardType="number-pad" value={waterAmount}
          onChangeText={setWaterAmount} maxLength={4} editable={!busy} style={styles.input} />
        <Button title={editingWater ? copy.save : t.dashboard.waterAdd}
          disabled={busy || !/^\d+$/.test(waterAmount) || Number(waterAmount) < minWater || Number(waterAmount) > maxWater}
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
      </>}
    </View>;
    })()}
    {day && <View style={[styles.panel, ui.card]}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10 }}>
          <View style={{
            width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center",
            backgroundColor: theme.accent,
          }}>
            <Icon name="weight" size={20} color={theme.primaryStrong} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text accessibilityRole="header" style={[styles.header, { fontSize: 16 }]}>{copy.weight}</Text>
            <Text style={ui.label}>
              {latest ? `${copy.recentWeight} · ${formatPlanDate(latest.day, locale)}` : weights ? copy.weightEmpty : t.loading}
            </Text>
          </View>
        </View>
        {!!weights?.length && <ButtonSurface accessibilityRole="button" accessibilityState={{ expanded: weightHistory }}
          onPress={() => setWeightHistory(current => !current)}
          style={{ flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44, paddingHorizontal: 6 }}>
          <Text style={{ color: theme.primaryStrong, fontSize: 14, fontWeight: "700" }}>{copy.history}</Text>
          <Icon name="chevronDown" size={16} color={theme.primaryStrong}
            style={{ transform: [{ rotate: weightHistory ? "180deg" : "0deg" }] }} />
        </ButtonSurface>}
      </View>
      {latest && <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 5 }} accessibilityLiveRegion="polite">
          <Text style={ui.stat}>{number.format(latest.weight_kg)}</Text>
          <Text style={[ui.label, { fontSize: 15 }]}>{copy.kg}</Text>
        </View>
        {weights && weights.length >= 2 && (() => {
          const ordered = [...weights].reverse();
          const values = ordered.map(item => item.weight_kg);
          const min = Math.min(...values);
          const max = Math.max(...values);
          const span = max - min;
          const pts = ordered.map((item, index) => ({
            x: 4 + (88 * index) / (ordered.length - 1),
            y: span === 0 ? 17 : 28 - ((item.weight_kg - min) / span) * 22,
          }));
          const lastPt = pts[pts.length - 1];
          return <Svg width={96} height={34} viewBox="0 0 96 34" accessible={false}>
            <Polyline points={pts.map(p => `${p.x},${p.y}`).join(" ")} fill="none"
              stroke={theme.primary} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
            <Circle cx={lastPt.x} cy={lastPt.y} r={3.5} fill={theme.primary} stroke={theme.surface} strokeWidth={2} />
          </Svg>;
        })()}
      </View>}
      <ButtonSurface accessibilityRole="button" accessibilityState={{ expanded: composer === "weight" }} disabled={busy}
        style={{
          flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
          minHeight: 46, paddingHorizontal: 16, borderRadius: 999, backgroundColor: theme.accent,
        }}
        onPress={() => { setError(""); setCamera(undefined); setComposer("weight"); }}>
        <Icon name="plus" size={17} color={theme.accentText} />
        <Text style={{ color: theme.accentText, fontSize: 15, fontWeight: "700" }}>{t.dashboard.logWeight}</Text>
      </ButtonSurface>
      {weightSheet && <JournalSheet title={t.dashboard.logWeight} date={formatPlanDate(day, locale)} locked={busy} close={closeComposer}
        footer={!camera && <View style={ui.weightActions}>
          <Button title={copy.cancel} variant="secondary" disabled={busy} onPress={closeComposer} style={ui.weightCancel} />
          <Button title={busy ? copy.working : weightConfirmation || weightFromPhoto ? copy.confirmWeight : copy.saveWeight}
            disabled={busy || !kg} onPress={() => { if (kg) saveWeight(day, kg, weightConfirmation); }} style={ui.weightSave} />
        </View>}>
        {dialog}
        {camera === "weight" ? <JournalCamera onCapture={photo => recognizePhoto("weight", photo)} onClose={() => setCamera(undefined)} disabled={busy} />
          : <>
            <View style={ui.weightField}>
              <TextInput accessibilityLabel={copy.weightValue} keyboardType="decimal-pad" placeholder="—"
                value={weightAmount} onChangeText={editWeight} editable={!busy} style={[styles.input, ui.weightNumber]} />
              <View pointerEvents="none" style={ui.weightUnits}>
                <Icon name="weight" size={26} color={theme.primaryStrong} />
                <Text accessible={false} style={ui.weightUnit}>{copy.kg}</Text>
              </View>
            </View>
            {weightConfirmation ? <Notice text={copy.weightConfirm.replace("{weight}", number.format(weightConfirmation.weight_kg))
              .replace("{newWeight}", number.format(Number(kg)))} /> : <>
              {latest && <View style={ui.weightLast}>
                <Icon name="history" size={16} color={theme.muted} />
                <Text style={ui.label}>{copy.recentWeight} <Text style={{ fontWeight: "700" }}>{number.format(latest.weight_kg)} {copy.kg}</Text></Text>
              </View>}
              {model.photoQuota ? <QuotaNotice /> :
                <ButtonSurface disabled={busy || offline} onPress={() => openCamera("weight")} style={ui.weightPhoto}
                  pressedStyle={{ backgroundColor: theme.waterSoft }}>
                  <Icon name={weightFromPhoto ? "check" : "camera"} color={theme.waterStrong} />
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text accessibilityLiveRegion="polite" style={ui.weightPhotoTitle}
                      accessibilityLabel={weightFromPhoto ? `${t.weightPhoto.review} ${weightAmount} ${copy.kg}` : undefined}>{weightFromPhoto ? t.weightPhoto.review : copy.weightPhoto}</Text>
                    <Text style={ui.weightPhotoHint}>{weightFromPhoto ? t.weightPhoto.check : t.weightPhoto.hint}</Text>
                  </View>
                  {weightFromPhoto ? <Text style={ui.weightRetake}>{t.weightPhoto.retake}</Text> : <Icon name="forward" size={18} color={theme.waterStrong} />}
                </ButtonSurface>}
              {weightAmount && !kg ? <Text accessibilityLiveRegion="polite" style={[ui.weightBasis, styles.dangerText]}>{copy.weightInvalid}</Text>
                : <Text style={ui.weightBasis}>{copy.weightBasis}</Text>}
            </>}
          </>}
        {!!error && <Notice text={error} alert />}
      </JournalSheet>}
      {weightHistory && !!weights?.length && (() => {
        const hiddenWeights = Math.max(0, weights.length - weightPreviewLimit);
        const visibleWeights = showAllWeights || hiddenWeights === 0 ? weights : weights.slice(0, weightPreviewLimit);
        return <View style={{ gap: 6, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.border }}>
          <Text style={ui.label}>{copy.weightHistory}</Text>
          {visibleWeights.map((weight, index) => <View key={weight.day} style={[
            { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingVertical: 6 },
            index > 0 && { borderTopWidth: 1, borderTopColor: theme.border },
          ]}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[styles.body, { fontWeight: "700" }]}>{number.format(weight.weight_kg)} {copy.kg}</Text>
              <Text style={ui.label}>{formatPlanDate(weight.day, locale)}</Text>
            </View>
            <ButtonSurface accessibilityRole="button"
              accessibilityLabel={`${copy.remove} ${number.format(weight.weight_kg)} ${copy.kg}, ${formatPlanDate(weight.day, locale)}`}
              disabled={busy}
              onPress={() => confirmRemove(() => nativeApi.DELETE("/weight-logs/{day}", {
                params: { path: { day: weight.day } },
              }))}
              style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" }}>
              <Icon name="trash" size={18} color={theme.danger} />
            </ButtonSurface>
          </View>)}
          {hiddenWeights > 0 && <ButtonSurface accessibilityRole="button" accessibilityState={{ expanded: showAllWeights }}
            onPress={() => setShowAllWeights(value => !value)}
            style={{
              flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
              minHeight: 44, borderTopWidth: 1, borderTopColor: theme.border, marginTop: 2, paddingTop: 6,
            }}>
            <Text style={{ color: theme.primaryStrong, fontSize: 14, fontWeight: "700" }}>
              {showAllWeights ? copy.showLess : copy.showMoreCount.replace("{count}", number.format(hiddenWeights))}
            </Text>
            <Icon name="chevronDown" size={16} color={theme.primaryStrong}
              style={{ transform: [{ rotate: showAllWeights ? "180deg" : "0deg" }] }} />
          </ButtonSurface>}
        </View>;
      })()}
    </View>}
  </Screen>
  <FitTabBar active="journal" />
  </View>;
}
