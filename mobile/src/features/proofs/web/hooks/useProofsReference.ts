"use client";

import { useEffect, useState } from "react";

import { proofsReference, type ProofsReference } from "../api";

let shared: Promise<ProofsReference> | null = null;

export function loadProofsReference(): Promise<ProofsReference> {
  shared ??= proofsReference().catch((error: unknown) => {
    shared = null;
    throw error;
  });
  return shared;
}

export function resetProofsReference(): void {
  shared = null;
}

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
