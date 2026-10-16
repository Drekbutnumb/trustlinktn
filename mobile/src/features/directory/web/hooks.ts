// SYNCED FROM frontend/src/features/directory/hooks.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
"use client";

import { useEffect, useState } from "react";

import { storePageOf, type StorePageRef } from "./api";

/** One answer per store for the whole visit: paging or a new filter never asks twice. */
const pages = new Map<string, Promise<StorePageRef | null>>();

function pageOf(profileId: string): Promise<StorePageRef | null> {
  let found = pages.get(profileId);
  if (!found) {
    found = storePageOf(profileId);
    pages.set(profileId, found);
  }
  return found;
}

/** For tests: forget what was asked. */
export function forgetStorePages(): void {
  pages.clear();
}

/**
 * The page of each listed store (`/stores/<slug>` and its name), asked once per store as the cards
 * appear. `undefined` while asking, `null` for a store without a page.
 */
export function useStorePages(profileIds: readonly string[]) {
  const [known, setKnown] = useState<ReadonlyMap<string, StorePageRef | null>>(() => new Map());
  const wanted = profileIds.join(",");
  useEffect(() => {
    let live = true;
    for (const id of wanted ? wanted.split(",") : []) {
      void pageOf(id).then((page) => {
        if (!live) return;
        setKnown((m) => {
          if (m.has(id) && m.get(id) === page) return m;
          const next = new Map(m);
          next.set(id, page);
          return next;
        });
      });
    }
    return () => {
      live = false;
    };
  }, [wanted]);
  return known;
}
