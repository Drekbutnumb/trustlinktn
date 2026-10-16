/**
 * Push notifications on the phone (the backend sends them: services/push, Expo Push API through the
 * outbox; decisions "Phone app — push notifications"). This module is the phone's side, without
 * React (the app frame's `PushBridge`, features/shell, drives it):
 *
 * - `loadNotifications()`: expo-notifications, loaded only on a build that can get pushes, so Expo
 *   Go (no remote pushes on Android since SDK 53) and the browser preview never load it;
 * - `registerThisPhone()`: the Android channel, the phone's permission (asked once, and only when
 *   one of her groups has push on), the Expo push token, then `POST /me/push-devices` (again for
 *   another account signed in on the phone: the backend moves the token to it);
 * - `unregisterThisPhone()`: `DELETE /me/push-devices/{id}`, run just before a sign-out leaves
 *   (`beforeSignOut`, the session still works then); the backend stops it on the sign-out anyway.
 *
 * A build without its EAS project id does nothing at all (one line in the development log).
 */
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

/** A line in the development log (Metro), never in a release build. */
export function pushLog(message: string): void {
  if (__DEV__) console.info(`[push] ${message}`);
}

/** This build's EAS project id (see `easProjectId`), or null. */
export function projectIdNow(): string | null {
  return easProjectId({
    easConfig: Constants.easConfig ?? null,
    extra: Constants.expoConfig?.extra,
    // written out in full: Expo puts EXPO_PUBLIC_* values into the bundle only in this form
    env: process.env.EXPO_PUBLIC_EAS_PROJECT_ID,
  });
}

/** Why this build gets no pushes (the browser, Expo Go on Android, no EAS project id), or null. */
export function pushBlockerNow(): PushBlocker | null {
  return pushBlocker({
    platform: Platform.OS,
    expoGo: inExpoGo(),
    projectId: projectIdNow(),
  });
}

let loading: Promise<NotificationsModule | null> | null = null;

/** expo-notifications when this build can get pushes, else null (it is never loaded then). */
export function loadNotifications(): Promise<NotificationsModule | null> {
  if (pushBlockerNow()) return Promise.resolve(null);
  // a lazy require (Metro bundles it, nothing runs it until here): Expo Go and the browser never do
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

/** The Android channel's words and colour (the reader's language, the theme's red). */
export interface PushChannel {
  name: string;
  description: string;
  lightColor: string;
}

/**
 * The one Android channel every push uses (`PUSH_CHANNEL_ID`; Android 13+ asks the permission only
 * once a channel exists). Its name and description follow the reader's language. Content hidden
 * on a locked screen (the sentence is neutral, still nobody else's business).
 */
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

/** A notification that comes while the app is open: in the list, no banner, no sound. */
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

/** How a registration ended. */
export type RegisterOutcome =
  | "registered" // sent to the backend now
  | "kept" // the same account and token were already sent during this run
  | "notWanted" // her groups all have push off: the phone did not ask its permission
  | "denied" // the phone's permission is refused (asked once, never again)
  | "blocked" // this build gets no pushes
  | "failed"; // no token (no network, no Firebase setup...) or the backend refused it

export interface RegisterOptions {
  /** The account signed in now. */
  userId: string;
  channel: PushChannel;
  /** Whether she wants pushes (her notification settings), read only before asking the permission. */
  wanted: () => Promise<boolean>;
  /**
   * She just switched push on in Paramètres › Notifications: the phone may ask its permission
   * again (once more; Android stops offering it after a second "no").
   */
  askAgain?: boolean;
}

// the account and token sent during this run (sent again once per start: `last_seen_at`)
let sentThisRun: string | null = null;

/** Registers this phone for the account signed in (see the module's comment). Never throws. */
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
    // no network, no Firebase setup in this build (google-services.json), the API refused it
    pushLog(`not registered: ${String(error)}`);
    return "failed";
  }
}

/** Forgets this phone's registration here (the backend already ended the sign-in). */
export function forgetRegistration(): void {
  sentThisRun = null;
  removeItem(KEYS.pushDevice);
}

/**
 * This phone stops getting the account's pushes (`DELETE /me/push-devices/{id}`), then forgets its
 * registration. Run with the session still valid (just before the sign-out). Never throws.
 */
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

/** Tests: back to a fresh start. */
export function resetPushForTests(): void {
  sentThisRun = null;
  loading = null;
}
