import Constants from "expo-constants";
import { Platform } from "react-native";

export const API_PORT = 8000;
export const WEB_PORT = 3000;
export const WEB_PREVIEW_API = "http://127.0.0.1:8001";
export const WEB_PREVIEW_SITE = "http://127.0.0.1:3100";
const FALLBACK_HOST = "127.0.0.1";

function trimSlashes(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

export function hostOf(url: string | null | undefined): string | null {
  if (!url) return null;
  const match = /^[a-z][a-z0-9+.-]*:\/\/(\[[^\]]+\]|[^/:?#\s]+)/i.exec(url.trim());
  return match ? match[1] : null;
}

export function hostOfHostUri(hostUri: string | null | undefined): string | null {
  if (!hostUri) return null;
  const rest = hostUri.trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, "");
  const bracketed = /^\[[^\]]+\]/.exec(rest);
  const host = bracketed ? bracketed[0] : rest.split(/[/:]/)[0];
  return host || null;
}

export interface OriginInputs {
  env?: string | null;
  platform: string;
}

export function resolveApiOrigin(inputs: OriginInputs & { hostUri?: string | null }): string {
  if (inputs.env && inputs.env.trim()) return trimSlashes(inputs.env);
  if (inputs.platform === "web") return WEB_PREVIEW_API;
  return `http://${hostOfHostUri(inputs.hostUri) ?? FALLBACK_HOST}:${API_PORT}`;
}

export function resolveWebOrigin(inputs: OriginInputs & { apiOrigin: string }): string {
  if (inputs.env && inputs.env.trim()) return trimSlashes(inputs.env);
  if (inputs.platform === "web" && trimSlashes(inputs.apiOrigin) === WEB_PREVIEW_API)
    return WEB_PREVIEW_SITE;
  return `http://${hostOf(inputs.apiOrigin) ?? FALLBACK_HOST}:${WEB_PORT}`;
}

export function apiOrigin(): string {
  return resolveApiOrigin({
    env: process.env.EXPO_PUBLIC_API_ORIGIN,
    platform: Platform.OS,
    hostUri: Constants.expoConfig?.hostUri,
  });
}

export function webOrigin(): string {
  return resolveWebOrigin({
    env: process.env.EXPO_PUBLIC_WEB_ORIGIN,
    platform: Platform.OS,
    apiOrigin: apiOrigin(),
  });
}

export const DEMO_TOOLS = __DEV__ || process.env.EXPO_PUBLIC_DEMO_TOOLS === "1";
