export type Theme = "dark" | "light";

/** localStorage key that remembers the visitor's choice. */
export const THEME_STORAGE_KEY = "tl-theme";

/** Attribute on <html> that the tokens (src/styles/tokens.css) read. */
export const THEME_ATTRIBUTE = "data-theme";

/** The design is dark first. */
export const DEFAULT_THEME: Theme = "dark";

export function isTheme(value: unknown): value is Theme {
  return value === "dark" || value === "light";
}

/**
 * Theme to apply at load: the stored choice, otherwise dark.
 *
 * The design is dark first (the drawing's `mode` defaults to "dark" and never
 * reads `prefers-color-scheme`): light is an opt-in through the toggle, which
 * stores the choice. The OS preference is deliberately not consulted, so a
 * first visit from a light-OS machine opens the dark scanner page like
 * everyone else. Mirrors the inline ThemeScript.
 */
export function resolveInitialTheme(stored: string | null | undefined): Theme {
  return isTheme(stored) ? stored : DEFAULT_THEME;
}
