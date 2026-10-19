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

  useEffect(() => {
    sync();
  }, [sync]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") syncRef.current();
    });
    return () => sub.remove();
  }, []);

  useEffect(
    () =>
      onCallDone((call) => {
        if (call.method === "PUT" && call.path === SETTINGS_PATH && call.status < 300) {
          syncRef.current(true);
        }
      }),
    [],
  );

  useEffect(() => beforeSignOut(() => unregisterThisPhone()), []);
  useEffect(() => {
    if (status === "signed_out") forgetRegistration();
  }, [status]);

  useEffect(() => {
    if (!N) return;
    const sub = N.addPushTokenListener(() => syncRef.current());
    return () => sub.remove();
  }, [N]);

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
