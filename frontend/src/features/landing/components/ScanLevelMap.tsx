"use client";

import { LevelMap, type LevelMapProps } from "@/features/levels";

import { useLastTier } from "./ScanFlow";

/**
 * The level map of the landing page: `LevelMap` with the tier of the last scan, read from
 * `ScanFlowProvider` (its dot breathes and carries the "résultat du scan" tag). A thin client
 * wrapper, so the section around it (`Journey`) stays a server component.
 */
export function ScanLevelMap(props: Omit<LevelMapProps, "currentTier">) {
  const { lastTier } = useLastTier();
  return <LevelMap currentTier={lastTier} {...props} />;
}
