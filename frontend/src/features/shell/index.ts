/**
 * The app frame (build map 2.1, drawing home-desktop): `AppFrame` wraps every app page in
 * src/app/[locale]/(app)/layout.tsx; each page renders its content in an `AppPage`.
 */
export { AppFrame } from "./components/AppFrame";
export { AppPage, type AppPageProps } from "./components/AppPage";
export { NotificationsScreen } from "./components/NotificationsScreen";
export { useTicketWindow, type TicketPreset } from "./tickets/TicketWindow";
export { DashboardFrame, DashboardStoreChip } from "./dashboard/DashboardFrame";
export { DASH_SUBS, subOf, type DashTabId } from "./dashboard/data";
export {
  isStaff,
  MOD_SECTIONS,
  MOD_TINT_VAR,
  ModerationFrame,
  modSectionHref,
  refreshModCounts,
  type ModSection,
  type ModSub,
  type ModTint,
} from "./moderation/ModerationFrame";
