/**
 * Level map feature (website `features/levels`): the evidence-state tiers as the website's phone
 * layout, a vertical list. Public surface only: `<LevelMap currentTier={...} />`; the tier list is
 * the website's own (`web/data.ts`, shared by `pnpm sync`).
 */
export { LevelMap, type LevelMapProps } from "./components/LevelMap";
