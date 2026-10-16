/**
 * What a screen shown as a tab of the bottom bar needs to know about the bar, given by the tabs'
 * layout (`<TabScreenProvider>` around each tab's screen):
 *
 * - `raise`: how far the bar's raised button (Réclamer) reaches above the bar, so a screen's footer
 *   keeps clear of it (0 when the bar has none);
 * - `actions`: the title row's end of a tab (the assistant, the bell), for a screen that is also a
 *   tab although it was written as a pushed screen (the Marché): its `Header back` then shows no
 *   back arrow (a tab has nowhere to go back to) and these actions after its own.
 *
 * Outside the tabs (a pushed screen) it is `null`.
 */
import { createContext, useContext, type ReactNode } from "react";

export interface TabScreenInfo {
  raise: number;
  actions?: ReactNode;
}

const TabScreenContext = createContext<TabScreenInfo | null>(null);

export const TabScreenProvider = TabScreenContext.Provider;

/** The tab this screen is shown in, or `null` on a pushed screen. */
export function useTabScreen(): TabScreenInfo | null {
  return useContext(TabScreenContext);
}
