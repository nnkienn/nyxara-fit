import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Switch, View } from "react-native";
import { apiData } from "@nyxara-fit/shared";
import { nativeApi, nativeError } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { Button, Notice, useFitStyles } from "@/components/ui/primitives";
import { Text } from "@/components/ui/typography";
import { useFitAppearance } from "@/components/ui/appearance";

// nnkienn: dùng công tắc gợi ý lưu trong hồ sơ cho cả web và app
export function RescuePreference() {
  const { t } = useLanguage();
  const styles = useFitStyles();
  const { theme } = useFitAppearance();
  const [enabled, setEnabled] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setError("");
    void nativeApi.GET("/meals/rescue", { signal }).then(apiData).then(result => {
      if (!signal.aborted) setEnabled(result.preferences.enabled);
    }).catch(failure => { if (!signal.aborted) setError(nativeError(failure, t)); });
    return () => controller.abort();
  }, [attempt, t]));

  // nnkienn: giữ lựa chọn cũ nếu backend chưa xác nhận cập nhật
  async function save(value: boolean) {
    setBusy(true);
    setError("");
    try {
      setEnabled(apiData(await nativeApi.PUT("/meals/rescue/preferences", { body: { enabled: value } })).enabled);
    } catch (failure) {
      setError(nativeError(failure, t));
    } finally {
      setBusy(false);
    }
  }

  return <View style={styles.row}>
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
      <Text style={[styles.body, { flex: 1 }]}>{t.nutrition.rescue}</Text>
      <Switch accessibilityLabel={t.nutrition.rescue} value={enabled ?? false} disabled={enabled === undefined || busy}
        trackColor={{ false: theme.track, true: theme.primary }} onValueChange={save} />
    </View>
    {error ? <><Notice text={error} alert /><Button title={t.retry} onPress={() => setAttempt(value => value + 1)} /></>
      : enabled === undefined && <Notice text={t.loading} />}
  </View>;
}
