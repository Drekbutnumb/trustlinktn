import { ApiError } from "@/lib/api";

/** Words for an error code, or null when this source has none. */
export type CodeWords = (code: string) => string | null;

/**
 * The sentence for an API error (the error envelope's `code`): the first source that knows the
 * code wins (the app's `errors.codes`, then the page's own words), else the fallback.
 */
export function apiErrorText(
  e: unknown,
  sources: readonly CodeWords[],
  fallback: string,
  network?: string,
): string {
  if (e instanceof ApiError) {
    if (e.status === 0 && network) return network;
    for (const words of sources) {
      const s = words(e.code);
      if (s) return s;
    }
  }
  return fallback;
}

/** The API refused: the page shows one line instead of a broken list. */
export function isForbidden(e: unknown): boolean {
  return e instanceof ApiError && e.status === 403;
}
