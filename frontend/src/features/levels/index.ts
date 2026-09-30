/**
 * Level map feature: the evidence-state tiers of the drawing, as a horizontal
 * map (desktop) or a vertical list (phone). Public surface only: the landing page renders
 * `<LevelMap currentTier={...} />`; the tier list (`data.ts`) is internal.
 */
export { LevelMap } from "./components/LevelMap";
export type { LevelMapProps } from "./components/LevelMap";
