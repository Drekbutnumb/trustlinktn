// SYNCED FROM frontend/src/features/proofs/hooks/useProofsReference.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
"use client";

import { useEffect, useState } from "react";

import { proofsReference, type ProofsReference } from "../api";

let shared: Promise<ProofsReference> | null = null;

/** The locker's reference, asked once per page load (every card and block reads the same). */
export function loadProofsReference(): Promise<ProofsReference> {
  shared ??= proofsReference().catch((error: unknown) => {
    shared = null; // asked again next time
    throw error;
  });
  return shared;
}

/** Tests: forget the reference asked before. */
export function resetProofsReference(): void {
  shared = null;
}

/** The kinds a kept file may be, the recorder's limits, the lengths (settings rows). */
export function useProofsReference(): ProofsReference | null {
  const [ref, setRef] = useState<ProofsReference | null>(null);
  useEffect(() => {
    let live = true;
    loadProofsReference().then(
      (r) => {
        if (live) setRef(r);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);
  return ref;
}
