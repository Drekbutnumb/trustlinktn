import { createContext, useContext, type ReactNode } from "react";

export interface TabScreenInfo {
  raise: number;
  actions?: ReactNode;
}

const TabScreenContext = createContext<TabScreenInfo | null>(null);

export const TabScreenProvider = TabScreenContext.Provider;

export function useTabScreen(): TabScreenInfo | null {
  return useContext(TabScreenContext);
}
