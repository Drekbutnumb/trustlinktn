"use client";

import { useTranslations } from "next-intl";
import { useCallback } from "react";

import { toast } from "@/components/ui";

import { UNDO_MS } from "../data";

const UNDO_ID = "settings-undo";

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
