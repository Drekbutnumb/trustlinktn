"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

import { ScanModeProvider } from "@/features/hero";
import type { Tier } from "@/lib/api";

interface LastTierContextValue {
  lastTier: Tier | null;
  setLastTier: (tier: Tier) => void;
}

const LastTierContext = createContext<LastTierContextValue | null>(null);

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

export function useLastTier(): LastTierContextValue {
  const context = useContext(LastTierContext);
  if (!context) {
    throw new Error("useLastTier() needs a <ScanFlowProvider> above it.");
  }
  return context;
}
