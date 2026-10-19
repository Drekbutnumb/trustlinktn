import { useShareIntent, type ShareIntent } from "expo-share-intent";
import { useEffect, useRef } from "react";
import { Platform } from "react-native";

import { ROUTES } from "@/lib/routes";
import { inExpoGo } from "@/lib/runtime";
import { checkHref, holdSharedFiles, shareTarget } from "@/lib/share";

import { openPath } from "../openPath";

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
