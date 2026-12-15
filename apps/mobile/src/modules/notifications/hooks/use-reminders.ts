import { router } from "expo-router";
import { useEffect } from "react";
import { AppState } from "react-native";
import { apiData } from "@nyxara-fit/shared";
import { nativeApi } from "@/client/api";
import { useNutritionQueue } from "@/modules/journal/hooks/use-nutrition-queue";
import { listenForReminder } from "../services/device";
import { refreshReminders } from "../services/sync";

// nnkienn: cập nhật khi trở lại ứng dụng và xác minh đích mở trước khi điều hướng
export function useReminders() {
  const { online } = useNutritionQueue();
  useEffect(() => {
    if (!online) return;
    refreshReminders();
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") refreshReminders();
    });
    return () => subscription.remove();
  }, [online]);
  useEffect(() => listenForReminder(id => {
    void nativeApi.GET("/me/notification-preferences", { params: { query: { opened: id } } })
      .then(apiData).then(result => router.navigate(result.destination === "workout" ? "/workout" : "/"))
      .catch(() => router.navigate("/"));
  }), []);
}
