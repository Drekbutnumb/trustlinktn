"use client";

import { LevelMap, type LevelMapProps } from "@/features/levels";

import { useLastTier } from "./ScanFlow";

export function ScanLevelMap(props: Omit<LevelMapProps, "currentTier">) {
  const { lastTier } = useLastTier();
  return <LevelMap currentTier={lastTier} {...props} />;
}
