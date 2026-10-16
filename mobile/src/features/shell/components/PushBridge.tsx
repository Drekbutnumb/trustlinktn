/**
 * Push notifications in the app frame (mounted once, app/_layout.tsx; the phone's side is
 * src/lib/push). On a build that can get them (a development build or the APK, with its EAS
 * project id; never Expo Go on Android, never the browser preview):
 *
 * - the phone registers for the account signed in (again when another account signs in on it, when
 *   its token changes, when the app comes back to the front after the permission was given in the
 *   phone's settings), and stops just before a sign-out leaves;
 * - her settings are respected: the backend sends per group and waits for the end of her quiet
 *   hours; the phone asks its permission only when one of her groups has push on, once, and once
 *   more when she switches push on in Paramètres › Notifications;
 * - one that comes while the app is open is quiet: in the list, no banner, no sound, a toast with
 *   its sentence, the bell's number again;
 * - a tap opens its page (`data.url`, a path of the website, which the app routes the same way),
 *   also when the tap started the app.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";

import { useToast } from "@/components/ui";
import { api, beforeSignOut, countersResourceFor, onCallDone, unwrap } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useTranslations } from "@/lib/i18n";
import {
  ensureChannel,
  forgetRegistration,
  loadNotifications,
  notificationPath,
  pushBlockerNow,
  pushLog,
  pushWanted,
  quietInForeground,
  registerThisPhone,
  unregisterThisPhone,
  type NotificationsModule,
  type PushBlocker,
  type PushChannel,
} from "@/lib/push";
import { useTheme } from "@/theme";

import { openPath } from "../openPath";

const SETTINGS_PATH = "/api/v1/me/notification-settings";

const BLOCKED: Record<Exclude<PushBlocker, "web">, string> = {
  expoGoAndroid:
    "Expo Go on Android gets no push notifications (since SDK 53): use a development build or the APK",
  noProjectId:
    "no EAS project id (app.json extra.eas.projectId or EXPO_PUBLIC_EAS_PROJECT_ID): push notifications are off",
};

/** Whether one of her groups has push on (unknown counts as yes: on by default). */
async function wantsPush(): Promise<boolean> {
  try {
    const settings = await unwrap(api.GET(SETTINGS_PATH));
    return pushWanted(settings.groups);
  } catch {
    return true;
  }
}

export function PushBridge() {
  const { status, user, store } = useAuth();
  const t = useTranslations("app.push");
  const theme = useTheme();
  const toast = useToast();
  const userId = status === "signed_in" ? (user?.id ?? null) : null;
  const [N, setN] = useState<NotificationsModule | null>(null);

  // the module, once (a build that gets no pushes never loads it)
  useEffect(() => {
    const blocker = pushBlockerNow();
    if (blocker) {
      if (blocker !== "web") pushLog(BLOCKED[blocker]);
      return;
    }
    let live = true;
    void loadNotifications().then((module) => {
      if (!live || !module) return;
      quietInForeground(module);
      setN(module);
    });
    return () => {
      live = false;
    };
  }, []);

  const channel = useMemo<PushChannel>(
    () => ({ name: t("channel"), description: t("channelText"), lightColor: theme.colors.red }),
    [t, theme.colors.red],
  );
  const channelRef = useRef(channel);
  useEffect(() => {
    channelRef.current = channel;
    // the channel's name follows the reader's language
    if (N) ensureChannel(N, channel).catch(() => undefined);
  }, [N, channel]);

  const sync = useCallback(
    (askAgain = false) => {
      if (!N || !userId) return;
      void registerThisPhone({
        userId,
        channel: channelRef.current,
        wanted: wantsPush,
        askAgain,
      }).then((outcome) => {
        if (outcome !== "kept") pushLog(`registration: ${outcome}`);
      });
    },
    [N, userId],
  );
  const syncRef = useRef(sync);
  useEffect(() => {
    syncRef.current = sync;
  });

  // the account signed in now (another account on this phone: registered again, the token moves)
  useEffect(() => {
    sync();
  }, [sync]);

  // back to the front: a permission given in the phone's settings meanwhile
  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") syncRef.current();
    });
    return () => sub.remove();
  }, []);

  // push switched on in Paramètres › Notifications: the permission may be asked once more
  useEffect(
    () =>
      onCallDone((call) => {
        if (call.method === "PUT" && call.path === SETTINGS_PATH && call.status < 300) {
          syncRef.current(true);
        }
      }),
    [],
  );

  // the sign-out: this phone stops first, with the session still valid
  useEffect(() => beforeSignOut(() => unregisterThisPhone()), []);
  // signed out without a sign-out call (a refresh refused, an account closed): forgotten here
  useEffect(() => {
    if (status === "signed_out") forgetRegistration();
  }, [status]);

  // a new token from Google / Apple: registered again
  useEffect(() => {
    if (!N) return;
    const sub = N.addPushTokenListener(() => syncRef.current());
    return () => sub.remove();
  }, [N]);

  // while the app is open: quiet (the handler), a toast with its sentence, the bell's number
  useEffect(() => {
    if (!N) return;
    const sub = N.addNotificationReceivedListener((notification) => {
      const { body, title } = notification.request.content;
      const words = body ?? title;
      if (words) toast.show(words);
      countersResourceFor(store)
        .reload()
        .catch(() => undefined);
    });
    return () => sub.remove();
  }, [N, toast, store]);

  // a tap: its page (also the tap that started the app)
  useEffect(() => {
    if (!N) return;
    const open = (response: ReturnType<NotificationsModule["getLastNotificationResponse"]>) => {
      if (!response || response.actionIdentifier !== N.DEFAULT_ACTION_IDENTIFIER) return;
      N.clearLastNotificationResponse();
      const path = notificationPath(response.notification.request.content.data);
      if (path) openPath(path);
    };
    open(N.getLastNotificationResponse());
    const sub = N.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [N]);

  return null;
}
