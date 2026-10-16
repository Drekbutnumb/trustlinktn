"use client";

import { useTranslations } from "next-intl";
import { useCallback } from "react";

import { toast } from "@/components/ui";

import { UNDO_MS } from "../data";

const UNDO_ID = "settings-undo";

/**
 * After a change that saved itself (a switch, a box of the notifications, the quiet hours, the word
 * for the delivery person): "Enregistré · Annuler" for five seconds (drawing settings-desktop, the
 * list's note). A newer change replaces the offer; "Annuler" saves the value from before.
 */
export function useUndo(): (undo: () => unknown) => void {
  const t = useTranslations("settings.undo");
  return useCallback(
    (undo) => {
      toast({
        id: UNDO_ID,
        title: t("saved"),
        variant: "success",
        duration: UNDO_MS,
        action: {
          label: t("go"),
          onClick: () => {
            void Promise.resolve()
              .then(undo)
              .catch(() => toast.error(t("failed")));
          },
        },
      });
    },
    [t],
  );
}
