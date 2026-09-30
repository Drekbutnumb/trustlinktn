/**
 * Inline script that sets `data-theme` on <html> before the first paint, so a
 * visitor who chose light mode never sees a dark flash (and vice versa).
 *
 * Order of precedence: the stored choice (localStorage "tl-theme"), else dark.
 * The OS preference is not consulted: the design is dark first and light is
 * an opt-in through the toggle. The same rule lives in `resolveInitialTheme`
 * (constants.ts); keep them in sync.
 *
 * Place it inside <head> of the root layout, and render the same default on
 * the server so React does not complain when the script changes it:
 *
 *   <html lang={locale} data-theme="dark" suppressHydrationWarning>
 *     <head><ThemeScript /></head>
 *     ...
 */
import { THEME_ATTRIBUTE, THEME_STORAGE_KEY } from "./constants";

export const THEME_SCRIPT = `(function(){var d=document.documentElement,k=${JSON.stringify(
  THEME_STORAGE_KEY,
)},a=${JSON.stringify(
  THEME_ATTRIBUTE,
)};try{var s=localStorage.getItem(k);d.setAttribute(a,(s==="light"||s==="dark")?s:"dark")}catch(e){d.setAttribute(a,"dark")}})();`;

export function ThemeScript() {
  return (
    <script
      id="tl-theme-script"
      // The script is a constant string built above; nothing from users.
      dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }}
    />
  );
}
