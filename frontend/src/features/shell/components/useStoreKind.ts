"use client";

import { useEffect, useState } from "react";

import { api, unwrap } from "@/lib/api";

/** How the account's store is verified: by its page elsewhere, or born on TrustLinkTN. */
export type StoreKind = "social" | "native";

/** One answer per account for the whole visit (the menu is on every page). */
const cache = new Map<string, Promise<StoreKind | null>>();

/**
 * Which tag the account button shows for a verified store (`GET /stores/mine`): a store born here
 * is "Vérifiée sur TrustLinkTN", never plain "Boutique vérifiée" (hard rule), even when it also
 * proved its pages elsewhere (they come back as `social` rows, linked to the store born here, and
 * its store page says "Vérifiée sur TrustLinkTN" too). Null while unknown or for a non-store.
 */
export function storeKindOf(
  stores: readonly { active: boolean; verification_kind: string }[],
): StoreKind | null {
  const active = stores.filter((s) => s.active);
  if (active.some((s) => s.verification_kind === "native")) return "native";
  if (active.some((s) => s.verification_kind === "social")) return "social";
  return null;
}

export function useStoreKind(userId: string | null, verifiedStore: boolean): StoreKind | null {
  const [kind, setKind] = useState<{ key: string; value: StoreKind | null } | null>(null);
  const key = userId && verifiedStore ? userId : null;

  useEffect(() => {
    if (!key) return;
    let live = true;
    let pending = cache.get(key);
    if (!pending) {
      pending = unwrap(api.GET("/api/v1/stores/mine")).then(storeKindOf, () => {
        cache.delete(key);
        return null;
      });
      cache.set(key, pending);
    }
    void pending.then((value) => {
      if (live) setKind({ key, value });
    });
    return () => {
      live = false;
    };
  }, [key]);

  return key && kind?.key === key ? kind.value : null;
}
