import { router, type Href } from "expo-router";

/** Accueil: the first tab (the website's "Retour à l'accueil" goes to its landing page). */
export const HOME_HREF = "/(tabs)/home" as Href;

/**
 * "Retour à l'accueil": closes the screens pushed above the tabs, then shows Accueil (a screen
 * opened from a link, with nothing under it, is replaced by Accueil).
 */
export function goHome(): void {
  if (router.canDismiss()) router.dismissAll();
  router.replace(HOME_HREF);
}
