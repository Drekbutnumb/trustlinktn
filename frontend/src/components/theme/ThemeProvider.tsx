"use client";

/**
 * Theme state for the app: `data-theme` on <html>, remembered in localStorage
 * ("tl-theme"), dark until the visitor chooses (the OS preference is not
 * consulted: the design is dark first, see constants.ts).
 *
 * The attribute is the single source of truth (ThemeScript sets it before
 * paint; this provider reads it and updates it). Components read the theme
 * with `useTheme()`; CSS reads it through the tokens, so most components
 * never need the hook at all.
 *
 * The provider also keeps `<meta name="theme-color">` (the browser bar on
 * phones) on the `--bg` of the current theme: the root layout renders the
 * dark value, a <meta> cannot read a CSS variable.
 */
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
  /** Current theme ("dark" on the server and during hydration). */
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

/* ---- tiny external store around the <html> attribute ---------------- */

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

/**
 * Put the theme's `--bg` in every `<meta name="theme-color">` of the page. The tag itself belongs
 * to the root layout (`viewport.themeColor`): it is only updated here, never created.
 */
function syncThemeColor(theme: Theme) {
  const color = THEME_COLOR[theme];
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
    if (meta.getAttribute("content") !== color) meta.setAttribute("content", color);
  });
}

/** Apply and remember a theme. Safe to call outside React (e.g. tests). */
export function setTheme(theme: Theme) {
  applyTheme(theme);
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    /* private mode or storage disabled: the choice lasts for the page only */
  }
}

/* ---- provider -------------------------------------------------------- */

export function ThemeProvider({ children }: { children: ReactNode }) {
  const theme = useSyncExternalStore(subscribe, readDom, readServer);

  useEffect(() => {
    // If ThemeScript did not run (tests, storybook), resolve the theme now.
    const wanted = resolveInitialTheme(readStored());
    if (document.documentElement.getAttribute(THEME_ATTRIBUTE) !== wanted) {
      applyTheme(wanted);
    }

    // Another tab changed the choice.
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
    // Next.js owns the tag and may insert a fresh one (with the layout's dark value) when the
    // <head> is re-rendered, e.g. on a navigation: bring it back to the current theme.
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
