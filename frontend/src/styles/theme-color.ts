/**
 * `--bg` of src/styles/tokens.css, one value per theme, for `<meta name="theme-color">` (the
 * browser chrome colour on phones). A <meta> cannot read a CSS variable, so the two values are
 * mirrored here; src/styles/__tests__/theme-color.test.ts fails when they drift from tokens.css.
 *
 * The root layout renders the dark value (the default theme, whatever the OS prefers);
 * ThemeProvider (src/components/theme) switches the tag when the visitor's theme is light.
 *
 * Raw colours are allowed in src/styles/** only (eslint no-restricted-syntax): import this
 * constant, never copy the hex elsewhere.
 */
export const THEME_COLOR = { dark: "#0a0c10", light: "#f4f5f8" } as const;

export type ThemeColorName = keyof typeof THEME_COLOR;
