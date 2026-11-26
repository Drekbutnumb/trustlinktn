import { useMe } from "@/lib/api";

import { audienceOf, type Audience } from "./data";

export * from "./data";
export { Bell } from "./components/Bell";
export { NotificationsScreen } from "./components/NotificationsScreen";
export { PreferencesButton, PreferencesCard, PreferencesSheet } from "./components/Preferences";
export { AuthGate } from "./components/AuthGate";
export { entryTarget, gateTarget } from "./gate";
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
export { NOTIFICATION_KINDS, notificationHref } from "./notifications";

export function useAudience(): { audience: Audience; staff: boolean; loading: boolean } {
  const { me, loading } = useMe();
  return {
    audience: audienceOf(me),
    staff: me?.role === "moderator" || me?.role === "admin",
    loading,
  };
}
