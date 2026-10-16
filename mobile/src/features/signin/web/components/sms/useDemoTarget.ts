// SYNCED FROM frontend/src/features/signin/components/sms/useDemoTarget.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
"use client";

import { useEffect, useRef } from "react";

import type { OnDemoTarget } from "./types";

/**
 * Tells the page what the dev demo box should follow: the number once complete, and how to
 * fill the code boxes while they are shown. Said again only when one of them changes (the
 * callback itself may change at every render of the page), and cleared when the screen
 * goes away (another tab, "Mot de passe oublié").
 */
export function useDemoTarget(
  onDemoTarget: OnDemoTarget,
  phone: string | null,
  fillCode: ((code: string) => void) | null,
): void {
  const callback = useRef(onDemoTarget);
  useEffect(() => {
    callback.current = onDemoTarget;
  });
  useEffect(() => {
    callback.current({ phone, fillCode });
  }, [phone, fillCode]);
  useEffect(() => () => callback.current({ phone: null, fillCode: null }), []);
}
