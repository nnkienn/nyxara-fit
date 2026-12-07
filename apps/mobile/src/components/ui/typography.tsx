import { isLoaded } from "expo-font";
import { StyleSheet, Text as NativeText, TextInput as NativeTextInput, type StyleProp, type TextStyle } from "react-native";
import type { ComponentProps } from "react";
import { useFitAppearance } from "./appearance";

export const fitFont = "FitInter";
export const fitFonts = { [fitFont]: require("../../../assets/fonts/inter-variable.ttf") };

// nnkienn: áp dụng độ đậm qua trục của Inter để chữ không bị in đậm giả
function withInter(style: StyleProp<TextStyle>): StyleProp<TextStyle> {
  if (!isLoaded(fitFont)) return style;
  const weight = StyleSheet.flatten(style)?.fontWeight;
  const axis = weight === "bold" ? 700 : weight === "normal" ? 400 : weight;
  return [{ fontFamily: fitFont }, style, axis && { fontWeight: "normal", fontVariationSettings: `'wght' ${axis}` }];
}

// nnkienn: dùng Inter cho chữ giao diện, giữ nguyên thuộc tính Text của React Native
export function Text({ style, ...props }: ComponentProps<typeof NativeText>) {
  const { theme } = useFitAppearance();
  return <NativeText {...props} style={withInter([{ color: theme.text }, style])} />;
}

// nnkienn: dùng cùng họ chữ cho ô nhập liệu và gợi ý nhập
export function TextInput({ style, ...props }: ComponentProps<typeof NativeTextInput>) {
  const { theme } = useFitAppearance();
  return <NativeTextInput placeholderTextColor={theme.muted} {...props} style={withInter([{ color: theme.text }, style])} />;
}
