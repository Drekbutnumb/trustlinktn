// SYNCED FROM frontend/src/features/dashboard-b/../shell/dashboard/data.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * "Ma boutique" as data (docs/design/dashboard-desktop.dc.html): nine tabs in four colour groups
 * (today red; selling amber; understanding blue; running the shop mint), each with a job line and,
 * for some, sections. Adding a tab or a section = one entry here (+ its words in shell.json).
 * A tab not built yet stays hidden (`built: false`).
 */
import type { IconName } from "@/components/ui";
import { dashboardHref } from "@/lib/routes";

export type DashTabId =
  | "today"
  | "orders"
  | "products"
  | "inbox"
  | "analysis"
  | "market"
  | "delivery"
  | "reputation"
  | "settings";

export type DashTint = "red" | "amber" | "blue" | "mint";

export interface DashTab {
  id: DashTabId;
  icon: IconName;
  tint: DashTint;
  href: string;
  built: boolean;
}

export const DASH_TABS: readonly DashTab[] = [
  { id: "today", icon: "home", tint: "red", href: dashboardHref("today"), built: true },
  { id: "orders", icon: "orders", tint: "amber", href: dashboardHref("orders"), built: true },
  { id: "products", icon: "tag", tint: "amber", href: dashboardHref("products"), built: true },
  // what waits for the store (order messages, questions, comments, reviews); every
  // conversation stays on the Messages page too
  { id: "inbox", icon: "chat", tint: "amber", href: dashboardHref("inbox"), built: true },
  { id: "analysis", icon: "list", tint: "blue", href: dashboardHref("analysis"), built: true },
  { id: "market", icon: "search", tint: "blue", href: dashboardHref("market"), built: true },
  { id: "delivery", icon: "truck", tint: "mint", href: dashboardHref("delivery"), built: true },
  {
    id: "reputation",
    icon: "shield",
    tint: "mint",
    href: dashboardHref("reputation"),
    built: true,
  },
  { id: "settings", icon: "sliders", tint: "mint", href: dashboardHref("settings"), built: true },
];

/** The colour of each group, as tokens. */
export const TINT_VAR: Record<DashTint, string> = {
  red: "var(--red-text)",
  amber: "var(--warn-text)",
  blue: "var(--step-blue)",
  mint: "var(--green)",
};

/** The sections of a tab (the segmented buttons on its job line), in the drawing's order. */
export const DASH_SUBS: Partial<Record<DashTabId, readonly string[]>> = {
  products: ["catalog", "stock", "releases"],
  analysis: ["answers", "reach"],
  market: ["price", "demand", "watch", "tags"],
  delivery: ["carriers", "zones", "transit", "returns", "cash"],
  reputation: ["public", "disputes", "reviews", "card"],
  settings: ["shop", "rules", "alerts", "replies"],
};

/** The tabs shown today, each with `sep` when its colour group starts. */
export function visibleTabs(): (DashTab & { sep: boolean })[] {
  const shown = DASH_TABS.filter((t) => t.built);
  return shown.map((t, i) => ({ ...t, sep: i > 0 && shown[i - 1]!.tint !== t.tint }));
}

/** The section to show: the asked one when the tab has it, else its first. */
export function subOf(tab: DashTabId, asked: string | null | undefined): string | null {
  const subs = DASH_SUBS[tab];
  if (!subs) return null;
  return asked && subs.includes(asked) ? asked : subs[0]!;
}

/** Sections that are pages of their own (a link instead of a button). */
export const DASH_SUB_HREF: Partial<Record<DashTabId, Record<string, string>>> = {
  products: {
    catalog: dashboardHref("products"),
    stock: dashboardHref("stock"),
    releases: dashboardHref("releases"),
  },
};

/** The search's highlighted result after an arrow key: down from nothing is the first, it stops at
 * both ends; no result, no highlight. */
export function searchActive(
  active: number | null,
  count: number,
  way: "down" | "up",
): number | null {
  if (count === 0) return null;
  if (active === null) return way === "down" ? 0 : count - 1;
  return way === "down" ? Math.min(count - 1, active + 1) : Math.max(0, active - 1);
}

/** A store's initials for its chip: "Chic Store" → "CS" (two words at most). */
export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}
