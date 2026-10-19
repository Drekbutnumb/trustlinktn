import type { components } from "@/lib/api";
import { storeHref } from "@/lib/routes";

export type Lookalike = components["schemas"]["LookalikeOut"];

export function lookalikeName(l: Lookalike): string {
  if (l.handle) return `@${l.handle}`;
  return l.name ?? l.url;
}

export function lookalikeHref(l: Lookalike): { href: string; external: boolean } {
  if (l.store_slug) return { href: storeHref(l.store_slug), external: false };
  return { href: l.url, external: true };
}

export function lookalikesOf(result: { lookalikes?: Lookalike[] | null }): Lookalike[] {
  return result.lookalikes ?? [];
}
