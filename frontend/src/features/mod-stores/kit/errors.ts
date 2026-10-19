import { ApiError } from "@/lib/api";

export type CodeWords = (code: string) => string | null;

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

export function isForbidden(e: unknown): boolean {
  return e instanceof ApiError && e.status === 403;
}
