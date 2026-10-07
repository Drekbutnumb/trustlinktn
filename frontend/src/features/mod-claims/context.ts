"use client";

import { createContext, useContext } from "react";

import type { QueueItem, QueueStage } from "./api";

/**
 * What the list (in the section's layout, it stays mounted) shares with the open case (the
 * `[id]` page): which case is open, how to open another, and what to do after a decision.
 */
export interface ClaimsNav {
  stage: QueueStage;
  openId: string | null;
  open: (id: string | null) => void;
  /** After a decision: queues and tab counts again; the next case opens when this one left. */
  afterDecision: (claimId: string, leftQueue: boolean) => void;
  refreshQueues: () => void;
  /** The case's row in the loaded queues (its badges), when it is in one. */
  itemOf: (id: string) => QueueItem | null;
  /** The first row of the list as shown (the oldest waiting by default). */
  firstId: string | null;
  /** How many claims the list shows. */
  shown: number;
  /** Show the keyboard help. */
  showHelp: () => void;
}

export const ClaimsNavContext = createContext<ClaimsNav | null>(null);

export function useClaimsNav(): ClaimsNav | null {
  return useContext(ClaimsNavContext);
}
