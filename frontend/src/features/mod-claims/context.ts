"use client";

import { createContext, useContext } from "react";

import type { QueueItem, QueueStage } from "./api";

export interface ClaimsNav {
  stage: QueueStage;
  openId: string | null;
  open: (id: string | null) => void;
  afterDecision: (claimId: string, leftQueue: boolean) => void;
  refreshQueues: () => void;
  itemOf: (id: string) => QueueItem | null;
  firstId: string | null;
  shown: number;
  showHelp: () => void;
}

export const ClaimsNavContext = createContext<ClaimsNav | null>(null);

export function useClaimsNav(): ClaimsNav | null {
  return useContext(ClaimsNavContext);
}
