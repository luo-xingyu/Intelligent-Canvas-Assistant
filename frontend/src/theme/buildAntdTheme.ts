import { theme, type ThemeConfig } from "antd";
import { fonts, presets } from "./presets";
import type { Appearance } from "../stores/useThemeStore";
function luminance(hex: string) {
  const [r, g, b] = hex
    .slice(1)
    .match(/../g)!
    .map((v) => {
      const c = parseInt(v, 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
// Fall back to black only for midtones where neither white nor navy reaches 4.5:1.
export function foreground(hex: string) {
  const l = luminance(hex);
  return 1.05 / (l + 0.05) >= 4.5
    ? "#FFFFFF"
    : (l + 0.05) / (luminance("#0F172A") + 0.05) >= 4.5
      ? "#0F172A"
      : "#000000";
}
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
      colorLink: color,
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
      Button: {
        borderRadius: 8,
        primaryColor: foreground(color),
        colorPrimary: color,
        colorLink: color,
      },
      Input: { borderRadius: 8 },
      Tag: { borderRadiusSM: 6 },
      Card: { borderRadiusLG: 14 },
    },
  };
}
