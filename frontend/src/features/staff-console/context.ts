"use client";

import { createContext, useContext } from "react";

import type { Me } from "@/lib/api";

import type { StaffAccess, StaffRank } from "./console-data";
import type { HealthState } from "./health";

export interface ConsoleState {
  me: Me;
  rank: StaffRank;
  name: string;
  access: StaffAccess | null;
  health: HealthState;
}

export const ConsoleContext = createContext<ConsoleState | null>(null);

export function useConsole(): ConsoleState | null {
  return useContext(ConsoleContext);
}
