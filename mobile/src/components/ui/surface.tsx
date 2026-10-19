import { createContext, useContext } from "react";

import type { ThemeColors } from "@/theme";

export type SurfaceToken = keyof ThemeColors;

const SurfaceContext = createContext<SurfaceToken>("bg");

export const SurfaceProvider = SurfaceContext.Provider;

export function useSurface(): SurfaceToken {
  return useContext(SurfaceContext);
}
