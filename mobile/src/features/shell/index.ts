import { useMe } from "@/lib/api";

import { audienceOf, type Audience } from "./data";

export * from "./data";
export { Bell } from "./components/Bell";
export { NotificationsScreen } from "./components/NotificationsScreen";
export { PreferencesButton, PreferencesCard, PreferencesSheet } from "./components/Preferences";
export { PushBridge } from "./components/PushBridge";
export { ShareReceiver } from "./components/ShareReceiver";
export {
  RAISED_SIZE,
  TAB_BAR_HEIGHT,
  TAB_RAISE,
  TabBar,
  type TabBarProps,
} from "./components/TabBar";
export { TabScreen } from "./components/TabScreen";
export { TitleActions } from "./components/TitleActions";
export { useRefocus } from "./useRefocus";
export { openPath } from "./openPath";
/**
 * How the bell words and links each notification: the website's own rules (synced from
 * frontend/src/features/shell/notifications.ts, `shared.json`): the sentence key and icon of every
 * kind, and the page a notice opens (by its kind, then the ids it carries).
 */
export { NOTIFICATION_KINDS, notificationHref } from "./notifications";

/** Who is using the app now (guest / buyer / store) and whether they are staff. */
export function useAudience(): { audience: Audience; staff: boolean; loading: boolean } {
  const { me, loading } = useMe();
  return {
    audience: audienceOf(me),
    staff: me?.role === "moderator" || me?.role === "admin",
    loading,
  };
}
