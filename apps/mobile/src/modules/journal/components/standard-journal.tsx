import { QuotaNotice } from "@/modules/home/components/home-settings";
import { RefreshControl,ScrollView,View } from "react-native";
import { Text,TextInput } from "@/components/ui/typography";
import { formatPlanDate, mealItemNutrition, servingText, shiftCalendarDay } from "@nyxara-fit/shared";
import { nativeApi } from "@/client/api";
import { ButtonSurface,Button,Icon,Notice,Screen } from "@/components/ui/primitives";
import { FitTabBar } from "@/components/navigation/fit-tab-bar";
import { FitTopBar } from "@/components/navigation/fit-top-bar";
import { FitMascotIdle } from "@/modules/health/components/fit-mascot-activity";
import { JournalCamera } from "../components/journal-camera";
import { NutritionMeter,NutritionSkeleton,NutritionSummary } from "../components/nutrition-summary";

import { mealTypes,type Meal,type MealType,type useJournal } from "../hooks/use-journal";
import { JournalSheet } from "./journal-sheet";
import { SaveMealRecipe } from "./recipes";
import { MealEntrySheet } from "./meal-entry-sheet";
import { OfflineMeals } from "./offline-meals";
import { WeeklyNutrition } from "./weekly-nutrition";
import { HabitTreeStrip } from "@/modules/home/components/habit-tree";

// nnkienn: hiển thị nhật ký theo ngày và mở biểu mẫu theo mục
export function StandardJournal({ model }: { model: ReturnType<typeof useJournal> }) {
  const {
    copy, t, weights, day, section, composer, meals, setError, setCamera, setMealType, setComposer, ui, openMeal,
    busy, number, setOpenMeal, theme, time, grams, editingMeal, styles, setEditingMeal, savePortions, confirmRemove,
    refreshing, refreshDay, dialog, top, today, draft, selectDay, days, locale, weekday, entry, loadError, load,
    setSection, water, error, message, undoable, undo, mealType, closeComposer, camera, recognizePhoto, openCamera,
    mealLimit, setMealLimit, saveWater,
    setEditingWater, setWaterAmount, waterAmount, editingWater, waterLimit, setWaterLimit, setWeightConfirmation,
    weightAmount, setWeightAmount, weightConfirmation, saveWeight, weightHistory, setWeightHistory,
    pending, repeat, rescue, rescueIndex, setRescueIndex, dismissRescue, setDishSeed, offline, setFoods,
  } = model;
  const sections = [["meal", copy.meals], ["water", t.dashboard.water]] as const;
  const choices = rescue?.suggestions ?? [];
  const suggested = !offline && day === today && rescue?.show && rescue.day === day
    ? choices[rescueIndex % choices.length] : undefined;
  const latest = weights?.[0];
  const mealSheet = !!day && section === "meal" && composer === "meal";
  const weightSheet = !!day && composer === "weight";
  const groups = new Map(meals?.groups.map(group => [group.meal_type ?? null, group]));
  const mealGroups: (MealType | null)[] = groups.has(null) ? [...mealTypes, null] : [...mealTypes];

  // nnkienn: mở cùng biểu mẫu ghi bữa và chuyển loại bữa được chọn cho API
  function openMealComposer(type?: MealType, seed?: Parameters<typeof setDishSeed>[0]) {
    setError("");
    setDishSeed(seed);
    setFoods(undefined);
    setCamera(undefined);
    setMealType(type);
    setComposer("meal");
  }

  // nnkienn: giữ thao tác xem, sửa và xóa của từng bữa trong nhóm do API trả
  function renderMeal(meal: Meal) {
    const names = meal.items.map(item => item.food.name).join(", ");
    return <View key={meal.id} style={ui.record}>
      <ButtonSurface accessibilityState={{ expanded: openMeal === meal.id }} disabled={busy}
        accessibilityLabel={`${names}, ${number.format(meal.calories)} ${t.plan.calorieUnit}`}
        onPress={() => setOpenMeal(current => current === meal.id ? undefined : meal.id)} style={ui.mealRow}>
        <View style={[ui.mealIcon, { backgroundColor: theme.accent }]}><Icon name="plate" color={theme.accentText} /></View>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={ui.mealName} numberOfLines={2}>{names}</Text>
          <View style={ui.chips}>
            <Text style={ui.label}>{time.format(new Date(meal.created_at))}</Text>
            {meal.items.length === 1 && <Text style={ui.label}>{number.format(meal.items[0].amount)} {copy.units[meal.items[0].food.unit]}</Text>}
          </View>
          <View style={ui.chips}>
            {([["protein_g", theme.protein, t.plan.protein], ["carb_g", theme.carbs, copy.carbsShort], ["fat_g", theme.fat, copy.fatShort]] as const)
              .map(([key, color, label]) => meal.macros?.[key] == null ? null
                : <Text key={key} style={[ui.chip, { backgroundColor: color + "2b" }]}>{label} {grams.format(meal.macros[key])} {t.plan.gram}</Text>)}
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
        {meal.items.map((item, index) => {
          const nutrition = mealItemNutrition(item, t, locale);
          return <View key={index} style={ui.row}>
            <Text style={styles.body}>{item.food.name}</Text>
            <Text style={ui.label}>{item.food.recipe_id ? t.recipes.title : nutrition.source} · {number.format(item.amount)} {copy.units[item.food.unit]}</Text>
            <Text style={ui.calories}>{nutrition.energy}</Text>
          </View>;
        })}
        {!offline && model.profileId && undoable?.id !== meal.id && <SaveMealRecipe profile={model.profileId} meal={meal} />}
        {!offline && <Button variant="secondary" disabled={busy || refreshing} onPress={() => model.toggleFavorite(meal)}
          title={meal.is_favorite ? t.nutrition.removeFavorite : t.nutrition.addFavorite} />}
        <View style={ui.row}>
          <Button title={t.nutrition.repeat} disabled={busy || !!draft || !!pending} variant="secondary" onPress={() => repeat(meal, today)} />
          <Button title={copy.edit} onPress={() => setEditingMeal({ id: meal.id, amounts: meal.items.map(item => String(item.amount)) })}
            disabled={busy} variant="secondary" />
          <Button title={copy.remove} variant="destructive" disabled={busy} onPress={() => confirmRemove(() => nativeApi.DELETE("/meals/{meal_id}", {
            params: { path: { meal_id: meal.id } },
          }))} />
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
      {day && today && <View style={ui.weightActions}>
        <ButtonSurface accessibilityLabel={copy.previousDay} disabled={busy || refreshing || !!draft || !!pending}
          onPress={() => selectDay(shiftCalendarDay(day, -1))} style={styles.iconButton}>
          <Icon name="back" size={18} color={theme.text} />
        </ButtonSurface>
        <ButtonSurface accessibilityLabel={copy.nextDay} disabled={busy || refreshing || !!draft || !!pending || day === today}
          onPress={() => selectDay(shiftCalendarDay(day, 1))} style={styles.iconButton}>
          <Icon name="back" size={18} color={theme.text} style={{ transform: [{ scaleX: -1 }] }} />
        </ButtonSurface>
      </View>}
    </View>
    {day && today && <ScrollView ref={days} horizontal contentContainerStyle={ui.dayStrip}
      showsHorizontalScrollIndicator={false} onContentSizeChange={() => {
        if (day > shiftCalendarDay(today, -4)) days.current?.scrollToEnd({ animated: false });
      }}>
      {Array.from({ length: 7 }, (_, offset) => shiftCalendarDay(day <= shiftCalendarDay(today, -7) ? shiftCalendarDay(day, 3) : today, offset - 6)).map(value => {
        const selected = value === day;
        return <ButtonSurface key={value} accessibilityLabel={formatPlanDate(value, locale)} accessibilityState={{ selected }}
          disabled={busy || refreshing || !!draft || !!pending} onPress={() => selectDay(value)}
          style={[ui.dayItem, selected && ui.dayItemActive]} pressedStyle={selected ? ui.dayItemActive : undefined}>
          <Text style={[ui.dayWeek, selected && ui.dayTextActive]}>{weekday.format(new Date(value + "T00:00:00Z"))}</Text>
          <Text style={[ui.dayNumber, selected && ui.dayTextActive]}>{value.slice(8)}</Text>
        </ButtonSurface>;
      })}
    </ScrollView>}
    {composer === "report" && model.profileId && <JournalSheet title={t.nutrition.weekly} close={closeComposer} locked={false}>
      <WeeklyNutrition key={model.profileId} profileId={model.profileId} />
    </JournalSheet>}
    {/* nnkienn: vườn nhỏ — chỉ ngày hôm nay mới chăm cây; tải lại khi số bữa, calo đã ăn hoặc nước thay đổi */}
    {day === today && meals && water && <HabitTreeStrip version={`${meals.total}:${meals.consumed_calories}:${water.total_ml}`} />}
    {draft && <Notice text={copy.discardMeal} />}
    {!entry && !meals && <NutritionSkeleton />}
    {!!loadError && <><Notice text={loadError} alert /><Button title={t.retry} onPress={() => load()} disabled={busy} variant="secondary" /></>}
    {meals && <NutritionSummary meals={meals} />}
    {model.underlogged && <Notice text={t.nutrition.possibly_underlogged} />}
    <OfflineMeals model={model} />
    {section === "meal" && model.profileId && !offline && <Button title={t.nutrition.weekly} variant="secondary"
      onPress={() => model.setComposer("report")} />}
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
        <Text accessibilityRole="header" style={styles.header}>{copy.meals}</Text>
        <Button title={copy.logMeal} variant="secondary" leadingIcon="plus" disabled={busy || refreshing || !!draft || !!pending}
          onPress={() => openMealComposer()} />
      </View>
      {meals && <Text style={ui.label}>{copy.savedMeals}: {number.format(meals.total)}</Text>}
      {mealSheet && <MealEntrySheet model={model} />}
      {meals?.meals.length === 0 && <View style={[styles.panel, ui.row]}>
        <FitMascotIdle size={48} /><Text style={[styles.muted, { flex: 1 }]}>{copy.mealsEmpty}</Text>
      </View>}
      {meals && mealGroups.map(type => {
        const group = groups.get(type);
        const name = type ? copy.mealTypes[type] : copy.unclassifiedMeals;
        return <View key={type ?? "unclassified"} style={[styles.panel, ui.card]}>
          <View style={ui.row}>
            <Text accessibilityRole="header" style={[styles.header, { flex: 1 }]}>{name}</Text>
            {group && <Text style={ui.calories}>{number.format(group.calories)} {t.plan.calorieUnit}</Text>}
            {type && <ButtonSurface accessibilityLabel={copy.logMealType.replace("{meal}", name.toLowerCase())}
              disabled={busy || refreshing || !!draft || !!pending} onPress={() => openMealComposer(type)} style={[styles.iconButton, ui.mealAdd]}>
              <Icon name="plus" color={theme.accentText} />
            </ButtonSurface>}
          </View>
          {meals.meals.filter(meal => (meal.meal_type ?? null) === type).map(renderMeal)}
        </View>;
      })}
      {meals && meals.total > mealLimit && mealLimit < 100 && <Button title={copy.more} disabled={busy} variant="secondary" onPress={() => setMealLimit(mealLimit + 10)} />}
    </View>}
    {water && <View style={[styles.panel, ui.card, ui.waterCard]}>
      <Text accessibilityRole="header" style={styles.header}>{t.dashboard.water}</Text>
      <View style={ui.waterSummary}>
        <Text style={ui.waterNumber} accessibilityLiveRegion="polite">{number.format(water.total_ml)} <Text style={ui.waterText}>{t.dashboard.milliliter}</Text></Text>
        <Text style={ui.waterText}>{t.dashboard.waterGoal.replace("{amount}", number.format(water.goal_ml))}</Text>
        <NutritionMeter value={water.total_ml} goal={water.goal_ml} color={theme.water} />
        <Text style={ui.waterText}>{water.remaining_ml > 0
          ? t.dashboard.waterRemaining.replace("{amount}", number.format(water.remaining_ml)) : t.dashboard.waterGoalReached}</Text>
      </View>
      {composer !== "water" && <Button title={t.dashboard.waterQuickAmount.replace("{amount}", number.format(water.glass_ml))}
        accessibilityLabel={t.dashboard.waterQuickAdd.replace("{amount}", number.format(water.glass_ml))}
        variant="water" leadingIcon="plus" busy={busy} onPress={() => saveWater(water.glass_ml)} />}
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
      </>}
    </View>}
    {day && <View style={[styles.panel, ui.card]}>
      <View style={ui.weightActions}>
        <View style={ui.weightSummary}>
          <Text accessibilityRole="header" style={styles.header}>{copy.weight}</Text>
          {latest ? <>
            <Text style={ui.stat} accessibilityLiveRegion="polite">{number.format(latest.weight_kg)} <Text style={ui.label}>{copy.kg}</Text></Text>
            <Text style={ui.label}>{formatPlanDate(latest.day, locale)}</Text>
          </> : weights && <Text style={ui.label}>{copy.weightEmpty}</Text>}
        </View>
        <ButtonSurface accessibilityState={{ expanded: composer === "weight" }} disabled={busy}
          style={[styles.button, styles.secondary]}
          onPress={() => { setError(""); setCamera(undefined); setWeightConfirmation(undefined); setComposer("weight"); }}>
          <Icon name="weight" size={18} color={theme.text} />
          <Text style={ui.sectionText}>{t.dashboard.logWeight}</Text>
        </ButtonSurface>
      </View>
      {weightSheet && <JournalSheet title={t.dashboard.logWeight} locked={busy} close={closeComposer}>
        {dialog}
        <View style={ui.row}>
          <Text style={ui.label}>{formatPlanDate(day, locale)}</Text>
          <Text style={ui.label}>{copy.weightBasis}</Text>
        </View>
        <Text style={styles.body}>{copy.weightValue}</Text>
        <TextInput accessibilityLabel={copy.weightValue} keyboardType="decimal-pad" value={weightAmount}
          onChangeText={value => { setWeightAmount(value); setWeightConfirmation(undefined); }} maxLength={6} editable={!busy} style={styles.input} />
        {model.photoQuota && <QuotaNotice />}
        {camera === "weight" ? <JournalCamera onCapture={photo => recognizePhoto("weight", photo)} onClose={() => setCamera(undefined)} disabled={busy} />
          : <><Text style={styles.muted}>{copy.weightPhotoHint}</Text>
            <Button title={copy.weightPhoto} onPress={() => openCamera("weight")} disabled={busy || offline} variant="secondary" /></>}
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
        <Icon name="back" size={18} color={theme.text} style={{ transform: [{ rotate: weightHistory ? "90deg" : "-90deg" }] }} />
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
