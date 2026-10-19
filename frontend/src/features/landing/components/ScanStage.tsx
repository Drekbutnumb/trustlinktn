"use client";

import { useCallback, useEffect, useState } from "react";

import { type ReportView, ScanConsole, type ScanRequest, type ScanState } from "@/features/console";
import { Hero, type ScanInput, useScanMode } from "@/features/hero";
import { detect } from "@/lib/scan";

import { useLastTier } from "./ScanFlow";

const SCAN_INPUT_ID = "scan-input";

function queryFromLocation(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const q = new URLSearchParams(window.location.search).get("q")?.trim();
    return q ? q : null;
  } catch {
    return null;
  }
}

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

  const onReset = useCallback(() => {
    setQuery("");
    document.getElementById(SCAN_INPUT_ID)?.focus();
  }, [setQuery]);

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
