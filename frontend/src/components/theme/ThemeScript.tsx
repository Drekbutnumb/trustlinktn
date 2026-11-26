"use client";

import { THEME_ATTRIBUTE, THEME_STORAGE_KEY } from "./constants";

export const THEME_SCRIPT = `(function(){var d=document.documentElement,k=${JSON.stringify(
  THEME_STORAGE_KEY,
)},a=${JSON.stringify(
  THEME_ATTRIBUTE,
)};try{var s=localStorage.getItem(k);d.setAttribute(a,(s==="light"||s==="dark")?s:"dark")}catch(e){d.setAttribute(a,"dark")}})();`;

export function themeScriptType(): string | undefined {
  return typeof window === "undefined" ? undefined : "text/plain";
}

export function ThemeScript() {
  return (
    <script
      id="tl-theme-script"
      type={themeScriptType()}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }}
    />
  );
}
