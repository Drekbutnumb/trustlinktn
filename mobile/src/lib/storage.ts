import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const web = Platform.OS === "web";

export function getItem(key: string): string | null {
  try {
    return web ? (globalThis.localStorage?.getItem(key) ?? null) : SecureStore.getItem(key);
  } catch {
    return null;
  }
}

export function setItem(key: string, value: string): void {
  try {
    if (web) globalThis.localStorage?.setItem(key, value);
    else SecureStore.setItem(key, value);
  } catch {}
}

export function removeItem(key: string): void {
  try {
    if (web) globalThis.localStorage?.removeItem(key);
    else void SecureStore.deleteItemAsync(key);
  } catch {}
}

export const KEYS = {
  refreshToken: "tl_refresh_token",
  deviceKey: "tl_device_key",
  locale: "tl_locale",
  theme: "tl_theme",
  reducedMotion: "tl_reduced_motion",
  pushDevice: "tl_push_device",
  pushAsked: "tl_push_asked",
  offlineOff: "tl_offline_off",
  offlineOwner: "tl_offline_owner",
} as const;
