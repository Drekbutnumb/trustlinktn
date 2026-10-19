export const PUSH_CHANNEL_ID = "default";

const EXPO_TOKEN = /^(?:ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{8,200}\]$/;

export function isExpoPushToken(token: unknown): token is string {
  return typeof token === "string" && EXPO_TOKEN.test(token);
}

export type PushBlocker = "web" | "expoGoAndroid" | "noProjectId";

export interface PushBuild {
  platform: string;
  expoGo: boolean;
  projectId: string | null;
}

export function pushBlocker(build: PushBuild): PushBlocker | null {
  if (build.platform !== "android" && build.platform !== "ios") return "web";
  if (build.expoGo && build.platform === "android") return "expoGoAndroid";
  if (!build.projectId) return "noProjectId";
  return null;
}

export function pushPlatform(platform: string): "android" | "ios" | null {
  return platform === "android" || platform === "ios" ? platform : null;
}

const PROJECT_ID = /^[A-Za-z0-9-]{8,64}$/;

function idOf(value: unknown): string | null {
  return typeof value === "string" && PROJECT_ID.test(value.trim()) ? value.trim() : null;
}

export interface ProjectIdSources {
  easConfig?: { projectId?: unknown } | null;
  extra?: unknown;
  env?: string | null;
}

export function easProjectId(sources: ProjectIdSources): string | null {
  const extra = sources.extra as { eas?: { projectId?: unknown } } | null | undefined;
  return (
    idOf(sources.easConfig?.projectId) ?? idOf(extra?.eas?.projectId) ?? idOf(sources.env ?? null)
  );
}

const MAX_PATH = 512;

export function notificationPath(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const url = (data as { url?: unknown }).url;
  if (typeof url !== "string") return null;
  const path = url.trim();
  if (!path.startsWith("/") || path.startsWith("//") || path.length > MAX_PATH) return null;
  if (/[\\\s]/.test(path) || /^\/[a-z][a-z0-9+.-]*:/i.test(path)) return null;
  return path;
}

export interface PushGroup {
  push?: boolean;
}

export function pushWanted(groups: readonly PushGroup[] | null | undefined): boolean {
  if (!groups || groups.length === 0) return true;
  return groups.some((g) => g.push !== false);
}

export interface PushRegistration {
  userId: string;
  token: string;
  id: string;
}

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
  } catch {}
  return null;
}

export function needsRegistration(
  kept: PushRegistration | null,
  userId: string,
  token: string,
): boolean {
  return !kept || kept.userId !== userId || kept.token !== token;
}
