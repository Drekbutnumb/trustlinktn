/**
 * "Accueil" on the phone (website: frontend/src/features/home + the bell of
 * frontend/src/features/shell; drawing docs/design/home-desktop.dc.html): the Litiges view in one
 * column, and every notification. The view switch (Litiges / Communautés / Marché) is shared with
 * the Communautés tab.
 */
export { HomeScreen } from "./components/HomeScreen";
export { NotificationsScreen } from "./components/NotificationsScreen";
export { ViewSwitch } from "./components/ViewSwitch";
export { HOME_VIEWS, viewHref, type HomeView } from "./views";
