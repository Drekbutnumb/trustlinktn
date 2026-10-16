import { router, type Href } from "expo-router";

const TRIES = 8;
const WAIT_MS = 250;

/**
 * Opens a path of the app (the website's paths) from outside a screen: a tapped notification, a
 * share from another app. Right after a cold start the navigator may not be mounted yet: the push
 * is tried again a few times, a quarter of a second apart.
 */
export function openPath(path: string, tries: number = TRIES): void {
  try {
    router.push(path as Href);
  } catch {
    if (tries > 1) setTimeout(() => openPath(path, tries - 1), WAIT_MS);
  }
}
