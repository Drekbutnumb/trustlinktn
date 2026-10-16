import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

/**
 * Small values kept on the phone: the refresh token and the device key in the encrypted store
 * (Android Keystore), the reader's choices (language, theme) too. Synchronous, so the session can
 * be read at start. In the browser preview: localStorage (never used by real users).
 */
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
  } catch {
    // A full or locked store: the value lives in memory for this run only.
  }
}

export function removeItem(key: string): void {
  try {
    if (web) globalThis.localStorage?.removeItem(key);
    else void SecureStore.deleteItemAsync(key);
  } catch {
    // nothing to remove
  }
}

/** The keys, in one place. */
export const KEYS = {
  refreshToken: "tl_refresh_token",
  deviceKey: "tl_device_key",
  locale: "tl_locale",
  theme: "tl_theme",
  reducedMotion: "tl_reduced_motion",
  /** This phone's push registration: `{ userId, token, id }` (src/lib/push). */
  pushDevice: "tl_push_device",
  /** "1" once the app asked the phone's permission for notifications (asked once, never nagged). */
  pushAsked: "tl_push_asked",
} as const;
