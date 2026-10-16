/**
 * "Partager vers TrustLinkTN" (mounted once in the app frame, app/_layout.tsx): a link or a text
 * shared from Instagram, Facebook, TikTok, a browser opens Vérifier with it (`/check?q=`); pictures,
 * videos or PDFs shared from the gallery or the files become the proofs of a new claim
 * (`/disputes/new`, the claim flow takes them: src/lib/share). The rules are in src/lib/share.ts.
 *
 * Needs a development build or the APK (the share target is a native intent filter, app.json's
 * expo-share-intent plugin): Expo Go and the browser preview leave it off. Android only for now
 * (an iOS share extension needs an App Group of the Apple developer account).
 */
import { useShareIntent, type ShareIntent } from "expo-share-intent";
import { useEffect, useRef } from "react";
import { Platform } from "react-native";

import { ROUTES } from "@/lib/routes";
import { inExpoGo } from "@/lib/runtime";
import { checkHref, holdSharedFiles, shareTarget } from "@/lib/share";

import { openPath } from "../openPath";

/** Off where the native share target does not exist (iOS has none yet, Expo Go, the browser). */
export function shareOff(): boolean {
  return Platform.OS !== "android" || inExpoGo();
}

export function ShareReceiver() {
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntent({
    disabled: shareOff(),
    resetOnBackground: true,
  });
  const handled = useRef<ShareIntent | null>(null);
  const reset = useRef(resetShareIntent);
  useEffect(() => {
    reset.current = resetShareIntent;
  });

  useEffect(() => {
    if (!hasShareIntent || handled.current === shareIntent) return;
    handled.current = shareIntent;
    const target = shareTarget(shareIntent);
    reset.current();
    if (!target) return;
    if (target.kind === "check") {
      openPath(checkHref(target.q));
    } else {
      holdSharedFiles(target.files);
      openPath(ROUTES.newClaim);
    }
  }, [hasShareIntent, shareIntent]);

  return null;
}
