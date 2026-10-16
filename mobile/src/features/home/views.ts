/**
 * The switch above Accueil and Communautés (the website's home `ViewSwitch`: Litiges /
 * Communautés / Marché, words `home.views.*`). On the phone each view is its own screen and all
 * three are tabs (the Marché without a button of its own in the bar): picking one jumps to it,
 * the bar stays. One item = one view.
 */
import { ROUTES } from "@/lib/routes";

export type HomeView = "disputes" | "communities" | "market";

export const HOME_VIEWS: readonly { id: HomeView; href: string; tab: boolean }[] = [
  { id: "disputes", href: "/(tabs)/home", tab: true },
  { id: "communities", href: "/(tabs)/communities", tab: true },
  { id: "market", href: ROUTES.market, tab: true },
];

/** Where picking `next` from the screen of `current` goes; `null` when it is the same view. */
export function viewHref(current: HomeView, next: HomeView): string | null {
  if (next === current) return null;
  return HOME_VIEWS.find((v) => v.id === next)?.href ?? null;
}
