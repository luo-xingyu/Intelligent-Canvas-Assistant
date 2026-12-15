import { theme, type ThemeConfig } from "antd";
import { fonts, presets } from "./presets";
import type { Appearance } from "../stores/useThemeStore";
export function buildAntdTheme(a: Appearance, dark: boolean): ThemeConfig {
  const color =
    a.accent === "custom" ? a.custom : presets[a.accent][dark ? 2 : 1];
  return {
    algorithm: [
      dark ? theme.darkAlgorithm : theme.defaultAlgorithm,
      ...(a.density === "compact" ? [theme.compactAlgorithm] : []),
    ],
    token: {
      colorPrimary: color,
      fontSize: a.font,
      fontFamily: fonts,
      borderRadius: 10,
      colorBgContainer: dark ? "#1C2029" : "#FFFFFF",
      colorBgLayout: dark ? "#0F1115" : "#F6F8FA",
      colorBgElevated: dark ? "#242936" : "#FFFFFF",
      colorText: dark ? "#F1F5F9" : "#0F172A",
      colorTextSecondary: dark ? "#94A3B8" : "#475569",
      colorBorder: dark ? "#3B4354" : "#CBD5E1",
      colorBorderSecondary: dark ? "#2A303E" : "#E5E9F0",
      colorSuccess: dark ? "#34D399" : "#059669",
      colorWarning: dark ? "#FBBF24" : "#D97706",
      colorError: dark ? "#F87171" : "#DC2626",
    },
    components: {
      Button: { borderRadius: 8 },
      Input: { borderRadius: 8 },
      Tag: { borderRadiusSM: 6 },
      Card: { borderRadiusLG: 14 },
    },
  };
}
