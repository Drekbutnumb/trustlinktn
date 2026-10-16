/**
 * The surface a piece of the kit sits on (the screen's ground, a card's panel, a sheet's paper):
 * what an edge fade melts into. Card, Sheet and ScreenFooter say theirs; a screen is `bg`.
 */
import { createContext, useContext } from "react";

import type { ThemeColors } from "@/theme";

export type SurfaceToken = keyof ThemeColors;

const SurfaceContext = createContext<SurfaceToken>("bg");

/** Children drawn on this surface (`<SurfaceProvider value="panel">`). */
export const SurfaceProvider = SurfaceContext.Provider;

/** The colour token of the surface under this point of the screen (default `bg`). */
export function useSurface(): SurfaceToken {
  return useContext(SurfaceContext);
}
