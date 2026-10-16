/**
 * The screen's hooks on the phone: the last method used on this device (the website keeps it in
 * localStorage, the phone in its own store), the card's shake and the pulsing dot (both off when
 * the reader asked for less motion), and the dev demo help (the persona probe, the last SMS).
 */
import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useState } from "react";
import { Animated, Platform } from "react-native";

import { DEMO_TOOLS } from "@/lib/config";
import { getItem, setItem } from "@/lib/storage";
import { useTheme } from "@/theme";

import { devInbox, devPersonas, type DevPersona } from "./api";
import {
  INBOX_LIMIT,
  INBOX_POLL_MS,
  isSigninMethod,
  LAST_METHOD_KEY,
  latestSms,
  type LastSms,
  type SigninMethod,
} from "./data";

/** "Dernière méthode utilisée sur cet appareil": read once, saved after a sign-in. */
export function useLastMethod(): [SigninMethod | null, (method: SigninMethod) => void] {
  const [last, setLast] = useState<SigninMethod | null>(() => {
    const stored = getItem(LAST_METHOD_KEY);
    return isSigninMethod(stored) ? stored : null;
  });
  const save = useCallback((method: SigninMethod) => {
    setItem(LAST_METHOD_KEY, method);
    setLast(method);
  }, []);
  return [last, save];
}

/** A light tap of the phone (never in the browser preview). */
export function haptic(kind: "success" | "error" | "warning"): void {
  if (Platform.OS === "web") return;
  const type =
    kind === "success"
      ? Haptics.NotificationFeedbackType.Success
      : kind === "error"
        ? Haptics.NotificationFeedbackType.Error
        : Haptics.NotificationFeedbackType.Warning;
  void Haptics.notificationAsync(type);
}

/**
 * The website's shake of a refused card or wrong code: `shake()` moves the value left and right;
 * with less motion it stays still (the red border and the buzz still say it).
 */
export function useShake(): { offset: Animated.Value; shake: () => void } {
  const t = useTheme();
  const [offset] = useState(() => new Animated.Value(0));
  const shake = useCallback(() => {
    if (t.reducedMotion) return;
    offset.setValue(0);
    const step = (to: number) =>
      Animated.timing(offset, {
        toValue: to,
        duration: 55,
        useNativeDriver: Platform.OS !== "web",
      });
    Animated.sequence([step(-7), step(7), step(-5), step(5), step(-2), step(0)]).start();
  }, [offset, t.reducedMotion]);
  return { offset, shake };
}

/** The pulsing red dot of the eyebrow (`tl-pulse`); still with less motion. */
export function usePulse(): Animated.Value {
  const t = useTheme();
  const [value] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (t.reducedMotion) {
      value.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(value, {
          toValue: 0.35,
          duration: t.durations.slow * 2,
          useNativeDriver: Platform.OS !== "web",
        }),
        Animated.timing(value, {
          toValue: 1,
          duration: t.durations.slow * 2,
          useNativeDriver: Platform.OS !== "web",
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [value, t.reducedMotion, t.durations.slow]);
  return value;
}

/**
 * The demo accounts when the API serves the demo tools (`GET /dev/personas`), else `null`: the
 * demo help then shows nothing (a 404 outside the demo, as on the website).
 */
export function useDemoPersonas(): DevPersona[] | null {
  const [personas, setPersonas] = useState<DevPersona[] | null>(null);
  useEffect(() => {
    if (!DEMO_TOOLS) return;
    let live = true;
    devPersonas()
      .then((list) => {
        if (live) setPersonas(list);
      })
      .catch(() => {
        if (live) setPersonas(null);
      });
    return () => {
      live = false;
    };
  }, []);
  return personas;
}

/**
 * The last SMS code the app sent to `phone` (E.164), read from `GET /dev/inbox` every 2 s while
 * `active`. Changing `wake` (the screen reaching its code step) reads again at once. A failed
 * read keeps what was found before (the website's `useLastSms`).
 */
export function useLastSms(phone: string | null, active: boolean, wake?: unknown): LastSms | null {
  const [found, setFound] = useState<{ phone: string; sms: LastSms } | null>(null);
  useEffect(() => {
    if (!active || !phone) return;
    let stopped = false;
    let busy = false;
    let controller: AbortController | null = null;
    const read = async () => {
      if (busy) return;
      busy = true;
      controller = new AbortController();
      try {
        const messages = await devInbox({ limit: INBOX_LIMIT, signal: controller.signal });
        if (stopped) return;
        const sms = latestSms(messages, phone);
        setFound((previous) => {
          if (!sms) return previous?.phone === phone ? null : previous;
          if (
            previous?.phone === phone &&
            previous.sms.at === sms.at &&
            previous.sms.text === sms.text
          ) {
            return previous;
          }
          return { phone, sms };
        });
      } catch {
        // offline or the API restarting: keep the last code, the next tick tries again
      } finally {
        busy = false;
      }
    };
    void read();
    const id = setInterval(() => void read(), INBOX_POLL_MS);
    return () => {
      stopped = true;
      clearInterval(id);
      controller?.abort();
    };
  }, [active, phone, wake]);
  return found && found.phone === phone ? found.sms : null;
}
