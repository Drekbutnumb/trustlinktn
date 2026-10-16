/**
 * The push notifications' rules, without the phone (tested in __tests__/push.test.ts):
 *
 * - which build may get them: never the browser preview, never Expo Go on Android (Expo removed
 *   remote pushes from it in SDK 53: a development build or the APK is needed), never a build
 *   without its EAS project id (Expo's push service names the app by it);
 * - where the EAS project id comes from: the build's own (`Constants.easConfig`, set by EAS Build),
 *   app.json `extra.eas.projectId` (what `eas init` writes), else `EXPO_PUBLIC_EAS_PROJECT_ID`;
 * - the page a tapped push opens: its `data.url`, a path of the website (backend
 *   services/push/links.py), taken only when it is one (never another site, never a scheme);
 * - whether she wants pushes at all (any group of Paramètres › Notifications with `push` on):
 *   the phone asks the permission only then, and never twice.
 */

/** The Android channel of every push (the backend sends none: Expo's default, "default"). */
export const PUSH_CHANNEL_ID = "default";

/** An Expo push token (the backend's own check, services/push/devices.py `TOKEN_PATTERN`). */
const EXPO_TOKEN = /^(?:ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{8,200}\]$/;

export function isExpoPushToken(token: unknown): token is string {
  return typeof token === "string" && EXPO_TOKEN.test(token);
}

/** Why this build gets no push notifications. */
export type PushBlocker = "web" | "expoGoAndroid" | "noProjectId";

export interface PushBuild {
  /** `Platform.OS`. */
  platform: string;
  /** `isRunningInExpoGo()`. */
  expoGo: boolean;
  projectId: string | null;
}

/** Why this build cannot get push notifications, or null when it can. */
export function pushBlocker(build: PushBuild): PushBlocker | null {
  if (build.platform !== "android" && build.platform !== "ios") return "web";
  if (build.expoGo && build.platform === "android") return "expoGoAndroid";
  if (!build.projectId) return "noProjectId";
  return null;
}

/** The platform the backend records (`PushDeviceIn.platform`), null off a phone. */
export function pushPlatform(platform: string): "android" | "ios" | null {
  return platform === "android" || platform === "ios" ? platform : null;
}

const PROJECT_ID = /^[A-Za-z0-9-]{8,64}$/;

function idOf(value: unknown): string | null {
  return typeof value === "string" && PROJECT_ID.test(value.trim()) ? value.trim() : null;
}

/** Where the EAS project id may be (all optional: a build without one gets no pushes). */
export interface ProjectIdSources {
  /** `Constants.easConfig` (EAS Build). */
  easConfig?: { projectId?: unknown } | null;
  /** `Constants.expoConfig.extra` (app.json `extra.eas.projectId`). */
  extra?: unknown;
  /** `process.env.EXPO_PUBLIC_EAS_PROJECT_ID`. */
  env?: string | null;
}

/** The EAS project id of this build, or null (then the phone never asks Expo for a token). */
export function easProjectId(sources: ProjectIdSources): string | null {
  const extra = sources.extra as { eas?: { projectId?: unknown } } | null | undefined;
  return (
    idOf(sources.easConfig?.projectId) ?? idOf(extra?.eas?.projectId) ?? idOf(sources.env ?? null)
  );
}

const MAX_PATH = 512;

/**
 * The page a tapped notification opens: `data.url` when it is a path of the app (the website's
 * paths: "/orders/<id>", "/messages?c=<id>", "/home?feed=community"...), else null (the app stays
 * where it is). Never a full URL, another site ("//host"), a scheme or a backslash.
 */
export function notificationPath(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const url = (data as { url?: unknown }).url;
  if (typeof url !== "string") return null;
  const path = url.trim();
  if (!path.startsWith("/") || path.startsWith("//") || path.length > MAX_PATH) return null;
  if (/[\\\s]/.test(path) || /^\/[a-z][a-z0-9+.-]*:/i.test(path)) return null;
  return path;
}

/** One group of Paramètres › Notifications, as far as push goes. */
export interface PushGroup {
  push?: boolean;
}

/**
 * Whether she wants push notifications for anything (a group with `push` on). Unknown settings
 * (not loaded, an error) count as yes: push is on by default in every group.
 */
export function pushWanted(groups: readonly PushGroup[] | null | undefined): boolean {
  if (!groups || groups.length === 0) return true;
  return groups.some((g) => g.push !== false);
}

/** What the phone remembers of its registration (storage `KEYS.pushDevice`). */
export interface PushRegistration {
  userId: string;
  token: string;
  /** The registration's id (`PushDeviceOut.id`), sent back to stop it. */
  id: string;
}

/** The kept registration, if it reads as one. */
export function parseRegistration(raw: string | null | undefined): PushRegistration | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<PushRegistration> | null;
    if (
      v &&
      typeof v.userId === "string" &&
      typeof v.id === "string" &&
      v.id.length >= 10 &&
      isExpoPushToken(v.token)
    ) {
      return { userId: v.userId, token: v.token, id: v.id };
    }
  } catch {
    // not JSON: forgotten
  }
  return null;
}

/**
 * Whether the phone must (re)register: no registration yet, another account signed in on it, or a
 * new token. The same account and token again is still sent once per start (the backend refreshes
 * `last_seen_at`), which the caller decides.
 */
export function needsRegistration(
  kept: PushRegistration | null,
  userId: string,
  token: string,
): boolean {
  return !kept || kept.userId !== userId || kept.token !== token;
}
