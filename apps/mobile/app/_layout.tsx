import { Stack } from "expo-router";
import { standard as t, theme } from "@nyxara-fit/shared";

// nnkienn: dùng điều hướng native để quay lại hướng dẫn hoặc lộ trình
export default function Layout() {
  return <Stack screenOptions={{
    headerStyle: { backgroundColor: theme.surface },
    headerTintColor: theme.text,
    contentStyle: { backgroundColor: theme.background },
    headerBackTitle: t.back,
  }}>
    <Stack.Screen name="index" options={{ title: t.brand }} />
    <Stack.Screen name="exercise/[exerciseId]" options={{ title: t.exercise }} />
  </Stack>;
}
