"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

import { DEFAULT_SCAN_MODE } from "../data";
import type { ScanMode } from "../types";

export interface ScanModeContextValue {
  mode: ScanMode;
  setMode: (mode: ScanMode) => void;
  query: string;
  setQuery: (query: string) => void;
}

const ScanModeContext = createContext<ScanModeContextValue | null>(null);

export interface ScanModeProviderProps {
  children: ReactNode;
  mode?: ScanMode;
  defaultMode?: ScanMode;
  onModeChange?: (mode: ScanMode) => void;
  defaultQuery?: string;
}

export function ScanModeProvider({
  children,
  mode: controlledMode,
  defaultMode = DEFAULT_SCAN_MODE,
  onModeChange,
  defaultQuery = "",
}: ScanModeProviderProps) {
  const [internalMode, setInternalMode] = useState<ScanMode>(defaultMode);
  const [query, setQuery] = useState(defaultQuery);
  const mode = controlledMode ?? internalMode;

  const setMode = useCallback(
    (next: ScanMode) => {
      if (next === mode) return;
      if (controlledMode === undefined) setInternalMode(next);
      setQuery("");
      onModeChange?.(next);
    },
    [mode, controlledMode, onModeChange],
  );

  const value = useMemo<ScanModeContextValue>(
    () => ({ mode, setMode, query, setQuery }),
    [mode, setMode, query],
  );

  return <ScanModeContext.Provider value={value}>{children}</ScanModeContext.Provider>;
}

export function useOptionalScanMode(): ScanModeContextValue | null {
  return useContext(ScanModeContext);
}

export function useScanMode(): ScanModeContextValue {
  const context = useContext(ScanModeContext);
  if (!context) {
    throw new Error(
      "useScanMode() needs a <ScanModeProvider> above it (the <Hero> component provides one).",
    );
  }
  return context;
}
