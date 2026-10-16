/**
 * The app frame's own parts (no website feature of that name: the website's frame is its route
 * files and `components/ui`): the 404 and error screens, each screen's error boundary keyed by the
 * signed-in account, and the notice of a refused camera permission.
 */
export {
  accountTrackerFor,
  ACCOUNT_KEY_START,
  identityOf,
  nextAccountKey,
  useAccountKey,
  type AccountKeyState,
  type Identity,
} from "./account";
export { ErrorScreen, type ErrorScreenProps } from "./components/ErrorScreen";
export { NotFoundScreen } from "./components/NotFoundScreen";
export { PermissionNotice } from "./components/PermissionNotice";
export { LayoutErrorBoundary, RootErrorBoundary } from "./components/RootErrorBoundary";
export { ScreenBoundary, ScreenFrame } from "./components/ScreenBoundary";
export { goHome, HOME_HREF } from "./navigation";
