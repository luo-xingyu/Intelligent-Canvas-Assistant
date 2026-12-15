import { create } from "zustand";
import { persist } from "zustand/middleware";
import { presets } from "../theme/presets";
export type Appearance = {
  mode: "light" | "dark" | "system";
  accent: keyof typeof presets | "custom";
  custom: string;
  density: "default" | "compact";
  font: number;
  collapsed: boolean;
};
export const useThemeStore = create<Appearance>()(
  persist<Appearance>(
    () => ({
      mode:
        localStorage.theme === "dark"
          ? "dark"
          : localStorage.theme === "light"
            ? "light"
            : "system",
      accent: "teal",
      custom: "#0D9488",
      density: "default",
      font: Math.min(16, Math.max(13, Number(localStorage.font) || 14)),
      collapsed: localStorage.rail === "1",
    }),
    { name: "zhike.appearance" },
  ),
);
export const change = useThemeStore.setState;
