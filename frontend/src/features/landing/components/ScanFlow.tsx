"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

import { ScanModeProvider } from "@/features/hero";
import type { Tier } from "@/lib/api";

/**
 * What the scan flow of the landing page shares across its sections: the tier of the last
 * scan. The scan stage (hero + console) writes it, the level map further down reads it.
 * Drawing: `tierResult` survives "Nouveau scan" and a mode change until the next result.
 */
interface LastTierContextValue {
  lastTier: Tier | null;
  setLastTier: (tier: Tier) => void;
}

const LastTierContext = createContext<LastTierContextValue | null>(null);

/**
 * The client shell of the landing page, and nothing more: the mode and the text of the paste
 * box (`ScanModeProvider`) plus the tier of the last scan. The sections themselves are its
 * `children`, rendered by the server (`LandingPage`); only `ScanStage` and `ScanLevelMap`
 * read this state, so a scan never re-renders the static sections.
 */
export function ScanFlowProvider({ children }: { children: ReactNode }) {
  return (
    <ScanModeProvider>
      <LastTierProvider>{children}</LastTierProvider>
    </ScanModeProvider>
  );
}

function LastTierProvider({ children }: { children: ReactNode }) {
  const [lastTier, setLastTier] = useState<Tier | null>(null);
  const value = useMemo<LastTierContextValue>(() => ({ lastTier, setLastTier }), [lastTier]);
  return <LastTierContext.Provider value={value}>{children}</LastTierContext.Provider>;
}

/** The tier of the last scan and its setter. Throws outside `<ScanFlowProvider>`. */
export function useLastTier(): LastTierContextValue {
  const context = useContext(LastTierContext);
  if (!context) {
    throw new Error("useLastTier() needs a <ScanFlowProvider> above it.");
  }
  return context;
}
