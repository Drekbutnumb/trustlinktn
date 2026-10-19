import Constants from "expo-constants";
import { Platform } from "react-native";

import { api, unwrap } from "@/lib/api";
import { inExpoGo } from "@/lib/runtime";
import { getItem, KEYS, removeItem, setItem } from "@/lib/storage";

import {
  easProjectId,
  isExpoPushToken,
  needsRegistration,
  parseRegistration,
  PUSH_CHANNEL_ID,
  pushBlocker,
  pushPlatform,
  type PushBlocker,
} from "./rules";

export * from "./rules";

export type NotificationsModule = typeof import("expo-notifications");

export function pushLog(message: string): void {
  if (__DEV__) console.info(`[push] ${message}`);
}

export function projectIdNow(): string | null {
  return easProjectId({
    easConfig: Constants.easConfig ?? null,
    extra: Constants.expoConfig?.extra,
    env: process.env.EXPO_PUBLIC_EAS_PROJECT_ID,
  });
}

export function pushBlockerNow(): PushBlocker | null {
  return pushBlocker({
    platform: Platform.OS,
    expoGo: inExpoGo(),
    projectId: projectIdNow(),
  });
}

let loading: Promise<NotificationsModule | null> | null = null;

export function loadNotifications(): Promise<NotificationsModule | null> {
  if (pushBlockerNow()) return Promise.resolve(null);
  loading ??= Promise.resolve()
    .then(
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      () => require("expo-notifications") as NotificationsModule,
    )
    .catch((error: unknown) => {
      pushLog(`expo-notifications could not load: ${String(error)}`);
      return null;
    });
  return loading;
}

export interface PushChannel {
  name: string;
  description: string;
  lightColor: string;
}

export async function ensureChannel(N: NotificationsModule, channel: PushChannel): Promise<void> {
  if (Platform.OS !== "android") return;
  await N.setNotificationChannelAsync(PUSH_CHANNEL_ID, {
    name: channel.name,
    description: channel.description,
    importance: N.AndroidImportance.HIGH,
    lightColor: channel.lightColor,
    lockscreenVisibility: N.AndroidNotificationVisibility.PRIVATE,
    showBadge: true,
  });
}

export function quietInForeground(N: NotificationsModule): void {
  N.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: false,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

function granted(
  N: NotificationsModule,
  perm: Awaited<ReturnType<NotificationsModule["getPermissionsAsync"]>>,
): boolean {
  return perm.granted || perm.ios?.status === N.IosAuthorizationStatus.PROVISIONAL;
}

export type RegisterOutcome = "registered" | "kept" | "notWanted" | "denied" | "blocked" | "failed";

export interface RegisterOptions {
  userId: string;
  channel: PushChannel;
  wanted: () => Promise<boolean>;
  askAgain?: boolean;
}

let sentThisRun: string | null = null;

export async function registerThisPhone(options: RegisterOptions): Promise<RegisterOutcome> {
  const N = await loadNotifications();
  const platform = pushPlatform(Platform.OS);
  const projectId = projectIdNow();
  if (!N || !platform || !projectId) return "blocked";
  try {
    await ensureChannel(N, options.channel);
    let perm = await N.getPermissionsAsync();
    const mayAsk = options.askAgain === true || getItem(KEYS.pushAsked) !== "1";
    if (!granted(N, perm) && perm.canAskAgain && mayAsk) {
      if (!(await options.wanted())) return "notWanted";
      setItem(KEYS.pushAsked, "1");
      perm = await N.requestPermissionsAsync();
    }
    if (!granted(N, perm)) return "denied";

    const token = (await N.getExpoPushTokenAsync({ projectId })).data;
    if (!isExpoPushToken(token)) {
      pushLog("Expo gave no push token this app can use");
      return "failed";
    }
    const kept = parseRegistration(getItem(KEYS.pushDevice));
    const key = `${options.userId}|${token}`;
    if (sentThisRun === key && !needsRegistration(kept, options.userId, token)) return "kept";
    const out = await unwrap(api.POST("/api/v1/me/push-devices", { body: { token, platform } }));
    setItem(KEYS.pushDevice, JSON.stringify({ userId: options.userId, token, id: out.id }));
    sentThisRun = key;
    return "registered";
  } catch (error) {
    pushLog(`not registered: ${String(error)}`);
    return "failed";
  }
}

export function forgetRegistration(): void {
  sentThisRun = null;
  removeItem(KEYS.pushDevice);
}

export async function unregisterThisPhone(): Promise<void> {
  const kept = parseRegistration(getItem(KEYS.pushDevice));
  forgetRegistration();
  if (!kept) return;
  try {
    await unwrap(
      api.DELETE("/api/v1/me/push-devices/{key}", { params: { path: { key: kept.id } } }),
    );
  } catch (error) {
    pushLog(`not unregistered: ${String(error)}`);
  }
}

export function resetPushForTests(): void {
  sentThisRun = null;
  loading = null;
}
