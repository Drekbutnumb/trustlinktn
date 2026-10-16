/**
 * The website's look on the phone: the same tokens (src/shared/tokens.ts, synced from
 * frontend/src/styles/tokens.css), dark by default with a full light mode, the same radii and
 * motion. Screens read them with `useTheme()` or `makeStyles()`; never a raw colour.
 */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { AccessibilityInfo, StyleSheet } from "react-native";
import { useEffect } from "react";

import {
  dark,
  durations,
  easings,
  light,
  radii,
  type ThemeColors,
  type ThemeShadows,
} from "@/shared/tokens";
import { getItem, KEYS, setItem } from "@/lib/storage";

export type ThemeMode = "dark" | "light";

export interface Theme {
  mode: ThemeMode;
  colors: ThemeColors;
  shadows: ThemeShadows;
  radii: typeof radii;
  durations: typeof durations;
  easings: typeof easings;
  /** The reader asked for less motion (system setting or Paramètres › Réduire les animations). */
  reducedMotion: boolean;
}

interface ThemeContextValue {
  theme: Theme;
  setMode: (mode: ThemeMode) => void;
  setReducedMotion: (on: boolean) => void;
}

const build = (mode: ThemeMode, reducedMotion: boolean): Theme => ({
  mode,
  colors: (mode === "dark" ? dark : light).colors,
  shadows: (mode === "dark" ? dark : light).shadows,
  radii,
  durations,
  easings,
  reducedMotion,
});

const ThemeContext = createContext<ThemeContextValue>({
  theme: build("dark", false),
  setMode: () => {},
  setReducedMotion: () => {},
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  // dark unless the reader chose light (the website's default)
  const [mode, setModeState] = useState<ThemeMode>(() =>
    getItem(KEYS.theme) === "light" ? "light" : "dark",
  );
  const [ownReduced, setOwnReduced] = useState(() => getItem(KEYS.reducedMotion) === "1");
  const [systemReduced, setSystemReduced] = useState(false);

  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((on) => {
      if (live) setSystemReduced(on);
    });
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setSystemReduced);
    return () => {
      live = false;
      sub.remove();
    };
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    setItem(KEYS.theme, next);
    setModeState(next);
  }, []);
  const setReducedMotion = useCallback((on: boolean) => {
    setItem(KEYS.reducedMotion, on ? "1" : "0");
    setOwnReduced(on);
  }, []);

  const value = useMemo(
    () => ({ theme: build(mode, ownReduced || systemReduced), setMode, setReducedMotion }),
    [mode, ownReduced, systemReduced, setMode, setReducedMotion],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  return useContext(ThemeContext).theme;
}

export function useThemeControls(): Omit<ThemeContextValue, "theme"> & { mode: ThemeMode } {
  const ctx = useContext(ThemeContext);
  return { mode: ctx.theme.mode, setMode: ctx.setMode, setReducedMotion: ctx.setReducedMotion };
}

/**
 * Styles built from the theme, once per theme:
 *   const useStyles = makeStyles((t) => ({ card: { backgroundColor: t.colors.panel } }));
 *   const s = useStyles();
 */
export function makeStyles<T extends StyleSheet.NamedStyles<T>>(
  factory: (theme: Theme) => T,
): () => T {
  const cache = new Map<string, T>();
  return function useStyles() {
    const theme = useTheme();
    const key = `${theme.mode}`;
    let styles = cache.get(key);
    if (!styles) {
      styles = StyleSheet.create(factory(theme));
      cache.set(key, styles);
    }
    return styles;
  };
}

export { radii, durations, easings };
export type { ThemeColors, ThemeShadows };
