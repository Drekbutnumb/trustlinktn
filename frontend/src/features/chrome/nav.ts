import type { ModuleState } from "@/lib/api";

import type { ChromeHref, ChromeModule, NavMatch } from "./data";

export type ChromeModules = Readonly<Record<ChromeModule, ModuleState>>;

export function itemState(item: { module?: ChromeModule }, modules: ChromeModules): ModuleState {
  return item.module ? modules[item.module] : "on";
}

export function normalizePath(pathname: string): string {
  const bare = pathname.split(/[?#]/, 1)[0] ?? "";
  const trimmed = bare.replace(/\/+$/, "");
  return trimmed === "" ? "/" : trimmed;
}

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

const LETTER = /[A-Za-zÀ-ɏ؀-ۿ]/;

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
