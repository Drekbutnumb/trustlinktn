import Constants from "expo-constants";
import { Platform } from "react-native";

/**
 * Where the API is. The phone never shares an origin with the API (no rewrites like the website),
 * so every call goes to an absolute URL:
 *
 * 1. `EXPO_PUBLIC_API_ORIGIN` when set (mobile/.env.local, e.g. `http://192.168.1.20:8000`);
 * 2. in the browser preview: the e2e API, `http://127.0.0.1:8001`;
 * 3. on a phone in development: the PC that serves the app (Expo's host address) on port 8000.
 */
export const API_PORT = 8000;
export const WEB_PREVIEW_API = "http://127.0.0.1:8001";

export function apiOrigin(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_ORIGIN;
  if (fromEnv) return fromEnv.replace(/\/+$/, "");
  if (Platform.OS === "web") return WEB_PREVIEW_API;
  const host = Constants.expoConfig?.hostUri?.split(":")[0];
  return `http://${host ?? "127.0.0.1"}:${API_PORT}`;
}

/** The website's address (links shared from the app open there; e.g. a dispute's public page). */
export function webOrigin(): string {
  return (process.env.EXPO_PUBLIC_WEB_ORIGIN ?? "http://127.0.0.1:3000").replace(/\/+$/, "");
}

/** Demo tools (persona switch, dev inbox): development builds, or forced for the jury demo. */
export const DEMO_TOOLS = __DEV__ || process.env.EXPO_PUBLIC_DEMO_TOOLS === "1";
