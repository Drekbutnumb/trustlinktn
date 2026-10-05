/**
 * The app frame (build map 2.1, drawing home-desktop): `AppFrame` wraps every app page in
 * src/app/[locale]/(app)/layout.tsx; each page renders its content in an `AppPage`.
 */
export { AppFrame } from "./components/AppFrame";
export { AppPage, type AppPageProps } from "./components/AppPage";
export { useTicketWindow, type TicketPreset } from "./tickets/TicketWindow";
