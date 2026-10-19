"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { THEME_COLOR } from "@/styles/theme-color";

import {
  DEFAULT_THEME,
  isTheme,
  resolveInitialTheme,
  THEME_ATTRIBUTE,
  THEME_STORAGE_KEY,
  type Theme,
} from "./constants";

export interface ThemeContextValue {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function readDom(): Theme {
  if (typeof document === "undefined") return DEFAULT_THEME;
  const value = document.documentElement.getAttribute(THEME_ATTRIBUTE);
  return isTheme(value) ? value : DEFAULT_THEME;
}

function readServer(): Theme {
  return DEFAULT_THEME;
}

function readStored(): Theme | null {
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isTheme(value) ? value : null;
  } catch {
    return null;
  }
}

function applyTheme(theme: Theme) {
  if (typeof document === "undefined") return;
  if (document.documentElement.getAttribute(THEME_ATTRIBUTE) !== theme) {
    document.documentElement.setAttribute(THEME_ATTRIBUTE, theme);
  }
  listeners.forEach((listener) => listener());
}

function syncThemeColor(theme: Theme) {
  const color = THEME_COLOR[theme];
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
    if (meta.getAttribute("content") !== color) meta.setAttribute("content", color);
  });
}

export function setTheme(theme: Theme) {
  applyTheme(theme);
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {}
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const theme = useSyncExternalStore(subscribe, readDom, readServer);

  useEffect(() => {
    const wanted = resolveInitialTheme(readStored());
    if (document.documentElement.getAttribute(THEME_ATTRIBUTE) !== wanted) {
      applyTheme(wanted);
    }

    const onStorage = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY && isTheme(event.newValue)) {
        applyTheme(event.newValue);
      }
    };
    window.addEventListener("storage", onStorage);

    return () => {
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    syncThemeColor(theme);
    if (typeof MutationObserver === "undefined") return;
    const observer = new MutationObserver(() => syncThemeColor(theme));
    observer.observe(document.head, { childList: true });
    return () => observer.disconnect();
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme(readDom() === "dark" ? "light" : "dark");
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({ theme, setTheme, toggleTheme }),
    [theme, toggleTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (context === null) {
    throw new Error("useTheme() must be used inside <ThemeProvider>.");
  }
  return context;
}
