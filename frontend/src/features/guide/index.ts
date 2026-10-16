/**
 * "Premiers pas", the guide of a new account (docs/contracts/guide.md section 2): `GuideHost`
 * once in the app layout; `useGuide()` for the entry points (the account menu's "Guide de
 * démarrage", "Ma boutique"'s "Visite guidée"); `GuideSettingsRow` in Paramètres › Aide.
 * The parts it lights up carry `data-guide="<anchor>"` (the `anchor` of each step in data.ts).
 */
export { GuideHost } from "./components/GuideHost";
export { GuideSettingsRow } from "./components/GuideSettingsRow";
export { useGuide, type UseGuide } from "./hooks";
