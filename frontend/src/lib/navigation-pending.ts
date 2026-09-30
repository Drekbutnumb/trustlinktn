import { useSyncExternalStore } from "react";

/**
 * "A navigation is on its way": the state behind the red scan line at the top of the viewport
 * (`NavigationPendingLine` in `@/components/motion`).
 *
 * Next.js tells whether a navigation is pending only to the `<Link>` that started it
 * (`useLinkStatus()`, which must be called inside that link). So every `Link` of
 * `@/i18n/navigation` carries an invisible reporter (`src/i18n/LinkPendingReporter.tsx`) that
 * writes its link's status here, and the line, mounted once in the layout, reads the sum.
 *
 * A set of pending links rather than one flag: a second click starts a new navigation before
 * the first link has reported that it stopped. A link that unmounts while pending (a menu sheet
 * or a popover that closes on click, the old page's links) can no longer report the end: it is
 * "orphaned" and stays pending until the page location changes (`settleOrphanedLinks()`, called
 * by the line) or, if the navigation never lands, for at most `ORPHAN_TIMEOUT_MS`.
 */

/** A navigation whose link is gone and whose page never came stops counting after this. */
export const ORPHAN_TIMEOUT_MS = 8000;

const pendingLinks = new Set<string>();
const orphans = new Map<string, ReturnType<typeof setTimeout>>();
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function forget(id: string): boolean {
  const timer = orphans.get(id);
  if (timer !== undefined) clearTimeout(timer);
  orphans.delete(id);
  return pendingLinks.delete(id);
}

/** A link's reporter: `pending` true when its navigation starts, false when it ends. */
export function reportLinkPending(id: string, pending: boolean): void {
  if (pending) {
    if (pendingLinks.has(id)) return;
    pendingLinks.add(id);
    emit();
  } else if (forget(id)) {
    emit();
  }
}

/** A link's reporter, when the link unmounts while its navigation is still pending. */
export function orphanLinkPending(id: string): void {
  if (!pendingLinks.has(id) || orphans.has(id)) return;
  orphans.set(
    id,
    setTimeout(() => reportLinkPending(id, false), ORPHAN_TIMEOUT_MS),
  );
}

/** The page location changed: the navigations of unmounted links have landed. */
export function settleOrphanedLinks(): void {
  let changed = false;
  for (const id of Array.from(orphans.keys())) changed = forget(id) || changed;
  if (changed) emit();
}

/** Snapshot outside React (tests, debugging). */
export function isNavigationPending(): boolean {
  return pendingLinks.size > 0;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** No navigation is pending while the server renders. */
const serverSnapshot = () => false;

/** `true` while a navigation started from a `Link` is pending (before the new page commits). */
export function useNavigationPending(): boolean {
  return useSyncExternalStore(subscribe, isNavigationPending, serverSnapshot);
}
