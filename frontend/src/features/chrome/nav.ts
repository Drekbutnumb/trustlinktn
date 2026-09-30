/**
 * Pure helpers of the chrome (no React): active-state detection, module gating and avatar
 * initials.
 */
import type { ModuleState } from "@/lib/api";

import type { ChromeHref, ChromeModule, NavMatch } from "./data";

/** What the probes say about each switchable module (from `useModules()`). */
export type ChromeModules = Readonly<Record<ChromeModule, ModuleState>>;

/**
 * Whether a nav / tab item may be offered (api map intro: feature-detect):
 * - `on`: render the link (always, for an item tied to no module);
 * - `unknown`: its module has not answered yet: no link (the bars keep its place, so
 *   nothing moves when the answer comes);
 * - `off`: its module is switched off: the item is not rendered at all.
 */
export function itemState(item: { module?: ChromeModule }, modules: ChromeModules): ModuleState {
  return item.module ? modules[item.module] : "on";
}

/** Path without query, hash or trailing slash: "/delivery/" -> "/delivery", "" -> "/". */
export function normalizePath(pathname: string): string {
  const bare = pathname.split(/[?#]/, 1)[0] ?? "";
  const trimmed = bare.replace(/\/+$/, "");
  return trimmed === "" ? "/" : trimmed;
}

/** Whether a nav / tab item is the current place, given the locale-less pathname. */
export function isNavActive(
  item: { href: ChromeHref; match: NavMatch },
  pathname: string,
): boolean {
  if (item.match === "never") return false;
  const current = normalizePath(pathname);
  const target = normalizePath(item.href.pathname);
  if (item.match === "exact") return current === target;
  if (target === "/") return true;
  return current === target || current.startsWith(`${target}/`);
}

// Latin (with accents) and Arabic letters: a masked phone number has none.
const LETTER = /[A-Za-zÀ-ɏ؀-ۿ]/;

/**
 * Initials for the avatar: the first letter of the first two words that contain a letter
 * ("Amira B." -> "AB"). Empty when the name is a masked number, so the caller shows an icon.
 */
export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter((word) => LETTER.test(word))
    .slice(0, 2)
    .map((word) => Array.from(word).find((char) => LETTER.test(char)) ?? "")
    .join("")
    .toUpperCase();
}
