import { useMemo, useSyncExternalStore } from "react";

import type { ChapterKey } from "./web/data";
import type { GuideState } from "./web/machine";
import { guideStore } from "./web/store";

/** The guide's state, shared by every part of the app (the website's `useGuideState`). */
export function useGuideState(): GuideState {
  return useSyncExternalStore(guideStore.subscribe, guideStore.getSnapshot, guideStore.getSnapshot);
}

export interface UseGuide {
  /** The Profil hub's "Guide de démarrage": the welcome, or "Pour aller plus loin" once the
   * essentials are done. */
  open(): void;
  /** Start a chapter (default "essentials"). */
  begin(chapter?: ChapterKey): void;
  /** "Ma boutique"'s "Visite guidée": the store's essentials until they are done, then the
   * chapter "Ma boutique". */
  beginStoreTour(): void;
  /** Paramètres › Aide "Revoir le guide": from the first step again. */
  restart(): void;
  /** A window or a step of the guide is on screen. */
  active: boolean;
}

/** What the entry points of the app use (`@/features/guide`), as on the website. */
export function useGuide(): UseGuide {
  const state = useGuideState();
  const active = state.view.kind !== "closed";
  return useMemo(
    () => ({
      open: () => void guideStore.send({ type: "open" }),
      begin: (chapter?: ChapterKey) => void guideStore.send({ type: "begin", chapter }),
      beginStoreTour: () => {
        void guideStore.load().then((server) => {
          const done = server?.chapters_done.includes("essentials") ?? false;
          guideStore.dispatch({ type: "begin", chapter: done ? "dashboard" : "essentials" });
        });
      },
      restart: () => void guideStore.send({ type: "restart" }),
      active,
    }),
    [active],
  );
}

/**
 * The step of the guide on screen (its key, `null` when none): a screen may show the part the step
 * talks about ("Filmez vos colis" opens "Mes envois" of Mes preuves).
 */
export function useGuideStep(): string | null {
  const { view } = useGuideState();
  return view.kind === "tour" ? view.step : null;
}
