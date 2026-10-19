"use client";

import { useEffect, useState } from "react";

import { storePageOf, type StorePageRef } from "./api";

const pages = new Map<string, Promise<StorePageRef | null>>();

function pageOf(profileId: string): Promise<StorePageRef | null> {
  let found = pages.get(profileId);
  if (!found) {
    found = storePageOf(profileId);
    pages.set(profileId, found);
  }
  return found;
}

export function forgetStorePages(): void {
  pages.clear();
}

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
