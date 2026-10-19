import { router, type Href } from "expo-router";

export const HOME_HREF = "/(tabs)/home" as Href;

export function goHome(): void {
  if (router.canDismiss()) router.dismissAll();
  router.replace(HOME_HREF);
}
