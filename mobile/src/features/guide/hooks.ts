import { useMemo, useSyncExternalStore } from "react";

import type { ChapterKey } from "./web/data";
import type { GuideState } from "./web/machine";
import { guideStore } from "./web/store";

export function useGuideState(): GuideState {
  return useSyncExternalStore(guideStore.subscribe, guideStore.getSnapshot, guideStore.getSnapshot);
}

export interface UseGuide {
  open(): void;
  begin(chapter?: ChapterKey): void;
  beginStoreTour(): void;
  restart(): void;
  active: boolean;
}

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

export function useGuideStep(): string | null {
  const { view } = useGuideState();
  return view.kind === "tour" ? view.step : null;
}
