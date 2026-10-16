/**
 * "Accueil" on the phone (website: frontend/src/features/home; drawing
 * docs/design/home-desktop.dc.html): the Litiges view in one column. The view switch (Litiges /
 * Communautés / Marché) is shared with the Communautés tab. Every notification is the shell's
 * (`/notifications`, as on the website).
 */
export { HomeScreen } from "./components/HomeScreen";
export { ViewSwitch } from "./components/ViewSwitch";
export { HOME_VIEWS, viewHref, type HomeView } from "./views";
