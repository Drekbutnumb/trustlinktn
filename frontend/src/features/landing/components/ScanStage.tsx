"use client";

import { useCallback, useEffect, useState } from "react";

import { type ReportView, ScanConsole, type ScanRequest, type ScanState } from "@/features/console";
import { Hero, type ScanInput, useScanMode } from "@/features/hero";
import { detect } from "@/lib/scan";

import { useLastTier } from "./ScanFlow";

/** `id` of the paste box: "Nouveau scan" hands keyboard focus back to it. */
const SCAN_INPUT_ID = "scan-input";

/** `?q=<store link>` (the console's permalink) scans on arrival; numbers never travel in a URL. */
function queryFromLocation(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const q = new URLSearchParams(window.location.search).get("q")?.trim();
    return q ? q : null;
  } catch {
    return null;
  }
}

/**
 * The hero column and the scan console, wired together: the one client component that owns
 * the scan flow of the landing page. The hero's `onScan` becomes the console's `request`, the
 * console reports its state back so the hero knows when it is idle / loading, and the tier of
 * a finished scan goes to the level map through `ScanFlowProvider`. The mode and the text of
 * the paste box are shared through `ScanModeProvider` (inside that same provider).
 *
 * Renders the two as siblings, with no element of its own: `HeroSection` (a server component)
 * is the frame that lays them out.
 */
export function ScanStage() {
  const { mode, setQuery } = useScanMode();
  const { setLastTier } = useLastTier();
  const [request, setRequest] = useState<ScanRequest | null>(null);
  const [phase, setPhase] = useState<ScanState["phase"]>("idle");

  const onScan = useCallback((input: ScanInput) => {
    setRequest({ ...input, nonce: Date.now() });
  }, []);

  const onStateChange = useCallback(
    (state: ScanState, view: ReportView | null) => {
      setPhase(state.phase);
      if (view) setLastTier(view.tier);
    },
    [setLastTier],
  );

  const onExample = useCallback(
    (example: ScanRequest) => setQuery(example.display ?? example.input ?? example.value ?? ""),
    [setQuery],
  );

  // "Nouveau scan": the box empties and takes the focus its button is giving up (the console
  // keeps the focus itself when nothing outside claims it), so keyboard users land where the
  // next input goes instead of on <body>.
  const onReset = useCallback(() => {
    setQuery("");
    document.getElementById(SCAN_INPUT_ID)?.focus();
  }, [setQuery]);

  // Permalink support: a shared console link (`/?q=instagram.com/...`) starts the same scan.
  // `setQuery` is a state setter, so this runs once on mount: the URL is read, not watched.
  // The scan is queued as a task (like a paste event would be), not set during the commit.
  useEffect(() => {
    const q = queryFromLocation();
    const detected = q ? detect(q, "buyer") : null;
    if (!detected || detected.kind !== "link") return;
    const id = window.setTimeout(() => {
      setQuery(detected.display);
      setRequest({ ...detected, nonce: Date.now() });
    }, 0);
    return () => window.clearTimeout(id);
  }, [setQuery]);

  return (
    <>
      <Hero
        onScan={onScan}
        idle={phase === "idle"}
        loading={phase === "scanning"}
        inputId={SCAN_INPUT_ID}
      />
      <ScanConsole
        mode={mode}
        request={request}
        onReset={onReset}
        onExample={onExample}
        onStateChange={onStateChange}
        className="max-xl:max-w-[720px]"
      />
    </>
  );
}
