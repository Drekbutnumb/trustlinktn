import { isRunningInExpoGo } from "expo";

/**
 * Whether the app runs inside Expo Go (Expo's own app from the store) rather than a development
 * build or the APK: Expo Go has only Expo's native modules, so no remote pushes on Android (since
 * SDK 53) and no "Partager vers TrustLinkTN" (the share target is a native intent filter).
 */
export function inExpoGo(): boolean {
  return isRunningInExpoGo();
}
