"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

import { DEFAULT_SCAN_MODE } from "../data";
import type { ScanMode } from "../types";

/**
 * The state the hero and the scan console share (the drawing's `who` and `text`):
 * which side is checking, and what is in the paste box. Switching the mode
 * empties the box, as in the drawing.
 */
export interface ScanModeContextValue {
  mode: ScanMode;
  setMode: (mode: ScanMode) => void;
  /** What is typed in the paste box. */
  query: string;
  setQuery: (query: string) => void;
}

const ScanModeContext = createContext<ScanModeContextValue | null>(null);

export interface ScanModeProviderProps {
  children: ReactNode;
  /** Controlled mode (pair with `onModeChange`). */
  mode?: ScanMode;
  /** Initial mode when uncontrolled (default `buyer`). */
  defaultMode?: ScanMode;
  onModeChange?: (mode: ScanMode) => void;
  /** Initial text of the paste box (default empty). */
  defaultQuery?: string;
}

/**
 * Wrap the landing page's hero and console together so both read the same mode
 * and query. `<Hero>` creates one itself when rendered outside a provider.
 */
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
      // Drawing: changing side clears the box (the samples of the other side take over).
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

/** The shared scan state, or `null` outside a provider. */
export function useOptionalScanMode(): ScanModeContextValue | null {
  return useContext(ScanModeContext);
}

/** The shared scan state. Throws outside `<ScanModeProvider>` (or `<Hero>`). */
export function useScanMode(): ScanModeContextValue {
  const context = useContext(ScanModeContext);
  if (!context) {
    throw new Error(
      "useScanMode() needs a <ScanModeProvider> above it (the <Hero> component provides one).",
    );
  }
  return context;
}
