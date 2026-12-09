import { isLoaded } from "expo-font";
import { createContext, useContext, useState, type ComponentProps } from "react";
import { StyleSheet, Text as NativeText, TextInput as NativeTextInput, type StyleProp, type TextStyle } from "react-native";
import { useFitAppearance } from "./appearance";

export const fitDisplayFont = "FitLexend";
const bodyFonts = ["FitBeVietnamRegular", "FitBeVietnamMedium", "FitBeVietnamSemibold", "FitBeVietnamBold"] as const;
export const fitFonts = {
  [fitDisplayFont]: require("../../../assets/fonts/lexend-variable.ttf"),
  [bodyFonts[0]]: require("../../../assets/fonts/be-vietnam-pro-regular.ttf"),
  [bodyFonts[1]]: require("../../../assets/fonts/be-vietnam-pro-medium.ttf"),
  [bodyFonts[2]]: require("../../../assets/fonts/be-vietnam-pro-semibold.ttf"),
  [bodyFonts[3]]: require("../../../assets/fonts/be-vietnam-pro-bold.ttf"),
};
export const ControlDisabledContext = createContext(false);

// nnkienn: tách chữ tiêu đề và số Lexend khỏi các family Be Vietnam Pro theo độ đậm tĩnh
function withFitFont(style: StyleProp<TextStyle>, heading = false): StyleProp<TextStyle> {
  const resolved = StyleSheet.flatten(style);
  const weight = resolved?.fontWeight;
  const display = heading || resolved?.fontFamily === fitDisplayFont || resolved?.fontVariant?.includes("tabular-nums");
  if (display) {
    if (!isLoaded(fitDisplayFont)) return [style, { fontFamily: undefined }];
    return [style, { fontFamily: fitDisplayFont, fontWeight: "normal",
      fontVariationSettings: { wght: weight === "bold" || Number(weight) >= 700 || (heading && weight == null) ? 700 : 600 } }];
  }
  const numericWeight = weight === "bold" ? 700 : Number(weight) || 400;
  const family = bodyFonts[numericWeight >= 700 ? 3 : numericWeight >= 600 ? 2 : numericWeight >= 500 ? 1 : 0];
  return isLoaded(family) ? [style, { fontFamily: family, fontWeight: "normal" }] : style;
}

// nnkienn: thống nhất font, giữ nguyên Dynamic Type và màu chữ của nút vô hiệu hóa
export function Text({ style, ...props }: ComponentProps<typeof NativeText>) {
  const { theme } = useFitAppearance();
  const disabled = useContext(ControlDisabledContext);
  return <NativeText {...props} style={withFitFont([{ color: theme.text }, style, disabled && { color: theme.muted }],
    props.accessibilityRole === "header")} />;
}

// nnkienn: dùng Be Vietnam Pro cho ô nhập, hiện rõ trạng thái nhập và vô hiệu hóa
export function TextInput({ style, onFocus, onBlur, ...props }: ComponentProps<typeof NativeTextInput>) {
  const { theme } = useFitAppearance();
  const [focused, setFocused] = useState(false);
  return <NativeTextInput placeholderTextColor={theme.muted} {...props}
    onFocus={event => { setFocused(true); onFocus?.(event); }}
    onBlur={event => { setFocused(false); onBlur?.(event); }}
    style={withFitFont([{ color: theme.text }, style, focused && { borderColor: theme.primary },
      props.editable === false && { color: theme.muted, backgroundColor: theme.disabled }])} />;
}
