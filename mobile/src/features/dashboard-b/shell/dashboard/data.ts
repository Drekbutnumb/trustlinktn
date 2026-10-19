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

export const TINT_VAR: Record<DashTint, string> = {
  red: "var(--red-text)",
  amber: "var(--warn-text)",
  blue: "var(--step-blue)",
  mint: "var(--green)",
};

export const DASH_SUBS: Partial<Record<DashTabId, readonly string[]>> = {
  products: ["catalog", "stock", "releases"],
  analysis: ["answers", "reach"],
  market: ["price", "demand", "watch", "tags"],
  delivery: ["carriers", "zones", "transit", "returns", "cash"],
  reputation: ["public", "disputes", "reviews", "card"],
  settings: ["shop", "rules", "alerts", "replies"],
};

export function visibleTabs(): (DashTab & { sep: boolean })[] {
  const shown = DASH_TABS.filter((t) => t.built);
  return shown.map((t, i) => ({ ...t, sep: i > 0 && shown[i - 1]!.tint !== t.tint }));
}

export function subOf(tab: DashTabId, asked: string | null | undefined): string | null {
  const subs = DASH_SUBS[tab];
  if (!subs) return null;
  return asked && subs.includes(asked) ? asked : subs[0]!;
}

export const DASH_SUB_HREF: Partial<Record<DashTabId, Record<string, string>>> = {
  products: {
    catalog: dashboardHref("products"),
    stock: dashboardHref("stock"),
    releases: dashboardHref("releases"),
  },
};

export function searchActive(
  active: number | null,
  count: number,
  way: "down" | "up",
): number | null {
  if (count === 0) return null;
  if (active === null) return way === "down" ? 0 : count - 1;
  return way === "down" ? Math.min(count - 1, active + 1) : Math.max(0, active - 1);
}

export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}
