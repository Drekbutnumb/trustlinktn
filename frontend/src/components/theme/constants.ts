export type Theme = "dark" | "light";

export const THEME_STORAGE_KEY = "tl-theme";

export const THEME_ATTRIBUTE = "data-theme";

export const DEFAULT_THEME: Theme = "dark";

export function isTheme(value: unknown): value is Theme {
  return value === "dark" || value === "light";
}

export function resolveInitialTheme(stored: string | null | undefined): Theme {
  return isTheme(stored) ? stored : DEFAULT_THEME;
}
