import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { apiData, FitApiError, shiftCalendarDay, waterProgressData, type components } from "@nyxara-fit/shared";
import { nativeApi, nativeError, storedSession } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { offlineDay, readOfflineDay, readOfflineProfile, saveCatalog, saveOfflineDay, saveOfflineProfile } from "../services/offline-store";
import { useNutritionQueue } from "./use-nutrition-queue";

type MealDay = components["schemas"]["DailyMeals" | "MealHistoryDay"];
type WeighIn = components["schemas"]["WeighIn"];

// nnkienn: đọc theo ngày và hồ sơ của máy chủ, dùng bản chụp cùng hồ sơ khi mất mạng
export function useJournalData(pastDay: string | undefined, mealLimit: number, waterLimit: number) {
  const { t } = useLanguage();
  const { online, refresh, state: { revision } } = useNutritionQueue();
  const [simple, setSimple] = useState<boolean>();
  const [profileId, setProfileId] = useState<string>();
  const [today, setToday] = useState<string>();
  const [meals, setMeals] = useState<MealDay>();
  const [water, setWater] = useState<components["schemas"]["WaterDay"]>();
  const [weights, setWeights] = useState<WeighIn[]>();
  const [rescue, setRescue] = useState<components["schemas"]["MealRescue"]>();
  const [entry, setEntry] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [catalogError, setCatalogError] = useState(false);
  const [classified, setClassified] = useState<components["schemas"]["NutritionDay"]>();
  const [offline, setOffline] = useState(!online);

  // nnkienn: mở lịch sử đã tải của đúng phiên và đúng múi giờ hồ sơ
  const loadCached = useCallback(async (signal?: AbortSignal) => {
    const session = await storedSession();
    if (!session) { router.replace("/"); return; }
    const profile = await readOfflineProfile(session.profile_id);
    if (signal?.aborted) return;
    if (!profile) { setLoadError(t.nutrition.catalogUnavailable); return; }
    const localDay = offlineDay(profile.timezone);
    const snapshot = await readOfflineDay(session.profile_id, pastDay ?? localDay);
    if (signal?.aborted) return;
    setProfileId(session.profile_id);
    setSimple(profile.ui_mode === "simple");
    setToday(localDay);
    setMeals(snapshot);
    setWater(undefined);
    setWeights(undefined);
    setRescue(undefined);
  }, [pastDay, t.nutrition.catalogUnavailable]);

  // nnkienn: lưu bữa gần đây và phiên bản kho trong cùng lần đọc Nhật ký
  const load = useCallback(async (signal?: AbortSignal) => {
    setLoadError("");
    setClassified(undefined);
    try {
      if (!online) { setOffline(true); await loadCached(signal); return; }
      const profile = apiData(await nativeApi.GET("/profiles/me", { signal }));
      if (signal?.aborted) return;
      setOffline(false);
      setProfileId(profile.id);
      setSimple(profile.ui_mode === "simple");
      if (profile.ui_mode === "simple") {
        const cached = await readOfflineProfile(profile.id);
        if (cached && !signal?.aborted) {
          setToday(offlineDay(cached.timezone));
          await saveOfflineProfile(profile.id, { ...cached, ui_mode: profile.ui_mode });
        }
        return;
      }

      if (pastDay) {
        void nativeApi.GET("/profiles/{profile_id}/weekly-summary", {
          params: { path: { profile_id: profile.id }, query: { day: pastDay } }, signal,
        }).then(apiData).then(summary => {
          if (!signal?.aborted) setClassified(summary.nutrition?.days.find(point => point.day === pastDay));
        }).catch(() => { if (!signal?.aborted) setClassified(undefined); });
      }

      const mealsRequest = pastDay
        ? nativeApi.GET("/meals", { params: { query: { day: pastDay, limit: mealLimit } }, signal }).then(apiData)
        : nativeApi.GET("/meals/today", { params: { query: { limit: mealLimit } }, signal }).then(apiData);
      const [mealResult, logs, weighIns, suggestion] = await Promise.allSettled([
        mealsRequest,
        nativeApi.GET("/water-logs", { params: { query: { day: pastDay, limit: waterLimit } }, signal })
          .then(result => waterProgressData(result, t.dashboard.waterProgressError)),
        nativeApi.GET("/weight-logs", { params: { query: { through: pastDay, limit: 10 } }, signal }).then(apiData),
        nativeApi.GET("/meals/rescue", { signal }).then(apiData),
      ] as const);
      if (signal?.aborted) return;
      const currentDay = suggestion.status === "fulfilled" ? suggestion.value.day :
        !pastDay && mealResult.status === "fulfilled" ? mealResult.value.day :
        !pastDay && logs.status === "fulfilled" ? logs.value.day : undefined;
      if (currentDay) setToday(currentDay);
      if (mealResult.status === "fulfilled") setMeals(mealResult.value);
      if (logs.status === "fulfilled") setWater(logs.value);
      if (weighIns.status === "fulfilled") setWeights(weighIns.value);
      setRescue(suggestion.status === "fulfilled" ? suggestion.value : undefined);
      if (suggestion.status === "fulfilled") {
        await saveOfflineProfile(profile.id, { ui_mode: profile.ui_mode, timezone: suggestion.value.timezone });
      }
      if (mealResult.status === "fulfilled" && currentDay) await saveOfflineDay(profile.id, mealResult.value, currentDay);

      const failure = [mealResult, logs, weighIns].find(result => result.status === "rejected");
      if (failure) throw failure.reason;
    } catch (failure) {
      if (signal?.aborted) return;
      if (failure instanceof FitApiError && failure.status === 401) router.replace("/");
      else if (failure instanceof TypeError) {
        setOffline(true);
        await loadCached(signal);
      } else setLoadError(nativeError(failure, t));
    } finally {
      if (!signal?.aborted) setEntry(true);
    }
  }, [loadCached, mealLimit, online, pastDay, t, waterLimit]);

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    void load(controller.signal).catch(failure => {
      if (!controller.signal.aborted) setLoadError(nativeError(failure, t));
    });
    return () => controller.abort();
  }, [load, revision, t]));

  useFocusEffect(useCallback(() => {
    void refresh();
    if (!online || !profileId || simple === undefined || !today) return;
    const controller = new AbortController();
    const { signal } = controller;
    const yesterday = shiftCalendarDay(today, -1);
    setCatalogError(false);
    void nativeApi.GET("/dishes/catalog", { signal }).then(apiData).then(async catalog => {
      if (!signal.aborted) await saveCatalog(catalog);
    }).catch(() => { if (!signal.aborted) setCatalogError(true); });
    void nativeApi.GET("/meals", { params: { query: { day: yesterday, limit: 100 } }, signal }).then(apiData).then(async report => {
      if (!signal.aborted) await saveOfflineDay(profileId, report, today);
    }).catch(() => { if (!signal.aborted) setCatalogError(true); });
    return () => controller.abort();
  }, [online, profileId, refresh, simple, today]));

  useFocusEffect(useCallback(() => {
    if (!online || pastDay || simple !== false || !profileId) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setInterval(() => {
      void nativeApi.GET("/meals/rescue", { signal }).then(apiData).then(result => {
        if (!signal.aborted) setRescue(result);
      }).catch(() => { if (!signal.aborted) setRescue(undefined); });
    }, 60_000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [online, pastDay, profileId, simple]));

  return { simple, profileId, today, meals, setMeals, water, setWater, weights, setWeights, rescue, setRescue,
    entry, setEntry, loadError, load, offline, catalogError, classified };
}
