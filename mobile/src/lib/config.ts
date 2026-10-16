import Constants from "expo-constants";
import { Platform } from "react-native";

/**
 * Where the API and the website are. The phone never shares an origin with the API (no rewrites like
 * the website), so every call goes to an absolute URL. Both live on the PC that runs the demo:
 *
 * API (`apiOrigin()`):
 * 1. `EXPO_PUBLIC_API_ORIGIN` when set (mobile/.env.local, or the eas.json profile of an APK);
 * 2. in the browser preview: the e2e API, `http://127.0.0.1:8001`;
 * 3. on a phone in development: the PC that serves the app (Expo's host address) on port 8000.
 *
 * Website (`webOrigin()`, links shared or opened from the app):
 * 1. `EXPO_PUBLIC_WEB_ORIGIN` when set;
 * 2. in the browser preview on the e2e API: that copy's website, `http://127.0.0.1:3100` (the
 *    `PUBLIC_BASE_URL` of the 8001 API, so the links the app writes, a shared dispute, and those
 *    the API writes, a shared report, name the same site);
 * 3. otherwise the API's PC on port 3000 (so a phone opens the PC's website, never itself; the demo
 *    day's pair: API 8000, website 3000).
 *
 * Files (uploads, proof, photos) use the presigned URLs the API signs with its
 * `S3_PUBLIC_ENDPOINT_URL` (mobile/README.md "Phone on the network").
 */
export const API_PORT = 8000;
export const WEB_PORT = 3000;
export const WEB_PREVIEW_API = "http://127.0.0.1:8001";
/** The website of the e2e copy (`web-e2e`): the `PUBLIC_BASE_URL` of `WEB_PREVIEW_API`. */
export const WEB_PREVIEW_SITE = "http://127.0.0.1:3100";
const FALLBACK_HOST = "127.0.0.1";

function trimSlashes(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

/** The host of an origin or URL: "http://192.168.1.20:8000/x" -> "192.168.1.20" (null if none). */
export function hostOf(url: string | null | undefined): string | null {
  if (!url) return null;
  const match = /^[a-z][a-z0-9+.-]*:\/\/(\[[^\]]+\]|[^/:?#\s]+)/i.exec(url.trim());
  return match ? match[1] : null;
}

/** The host of Expo's `hostUri` ("192.168.1.20:8081" -> "192.168.1.20"; null when absent). */
export function hostOfHostUri(hostUri: string | null | undefined): string | null {
  if (!hostUri) return null;
  const rest = hostUri.trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, "");
  const bracketed = /^\[[^\]]+\]/.exec(rest);
  const host = bracketed ? bracketed[0] : rest.split(/[/:]/)[0];
  return host || null;
}

export interface OriginInputs {
  /** The `EXPO_PUBLIC_*` value of the build, if any. */
  env?: string | null;
  /** `Platform.OS`. */
  platform: string;
}

/** Where the API is (pure: the inputs come from the build and Expo). */
export function resolveApiOrigin(inputs: OriginInputs & { hostUri?: string | null }): string {
  if (inputs.env && inputs.env.trim()) return trimSlashes(inputs.env);
  if (inputs.platform === "web") return WEB_PREVIEW_API;
  return `http://${hostOfHostUri(inputs.hostUri) ?? FALLBACK_HOST}:${API_PORT}`;
}

/**
 * Where the website is (pure): the API's PC on port 3000 unless the build says otherwise; the
 * browser preview on the e2e API pairs with that copy's website.
 */
export function resolveWebOrigin(inputs: OriginInputs & { apiOrigin: string }): string {
  if (inputs.env && inputs.env.trim()) return trimSlashes(inputs.env);
  if (inputs.platform === "web" && trimSlashes(inputs.apiOrigin) === WEB_PREVIEW_API)
    return WEB_PREVIEW_SITE;
  return `http://${hostOf(inputs.apiOrigin) ?? FALLBACK_HOST}:${WEB_PORT}`;
}

export function apiOrigin(): string {
  return resolveApiOrigin({
    // written out in full: Expo puts EXPO_PUBLIC_* values into the bundle only in this form
    env: process.env.EXPO_PUBLIC_API_ORIGIN,
    platform: Platform.OS,
    hostUri: Constants.expoConfig?.hostUri,
  });
}

/** The website's address (links shared from the app open there; e.g. a dispute's public page). */
export function webOrigin(): string {
  return resolveWebOrigin({
    env: process.env.EXPO_PUBLIC_WEB_ORIGIN,
    platform: Platform.OS,
    apiOrigin: apiOrigin(),
  });
}

/** Demo tools (persona switch, dev inbox): development builds, or forced for the jury demo. */
export const DEMO_TOOLS = __DEV__ || process.env.EXPO_PUBLIC_DEMO_TOOLS === "1";
