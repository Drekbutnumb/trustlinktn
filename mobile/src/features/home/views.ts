import { ROUTES } from "@/lib/routes";

export type HomeView = "disputes" | "communities" | "market";

export const HOME_VIEWS: readonly { id: HomeView; href: string; tab: boolean }[] = [
  { id: "disputes", href: "/(tabs)/home", tab: true },
  { id: "communities", href: "/(tabs)/communities", tab: true },
  { id: "market", href: ROUTES.market, tab: true },
];

export function viewHref(current: HomeView, next: HomeView): string | null {
  if (next === current) return null;
  return HOME_VIEWS.find((v) => v.id === next)?.href ?? null;
}
