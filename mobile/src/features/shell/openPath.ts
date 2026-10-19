import { router, type Href } from "expo-router";

const TRIES = 8;
const WAIT_MS = 250;

export function openPath(path: string, tries: number = TRIES): void {
  try {
    router.push(path as Href);
  } catch {
    if (tries > 1) setTimeout(() => openPath(path, tries - 1), WAIT_MS);
  }
}
