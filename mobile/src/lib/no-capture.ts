/**
 * No screenshot, no screen recording while a screen shows what must not leave it (expo-screen-capture):
 * evidence originals (a party's dispute), a buyer's phone and address inside an order (the store's
 * side), a watermarked private report (a buyer's, a delivery agent's, a buyer's record seen by a
 * store). Never elsewhere: only while `active` and while that screen has the focus (a screen pushed
 * over it lets the phone capture again; coming back blocks it again).
 *
 * - Android: screenshots and recordings come out black and the recent-apps preview is blank
 *   (FLAG_SECURE on the window). A sheet is a window of its own that copies the block only when it
 *   opens: a sheet opened over a blocked screen is blocked too; a sheet that shows such things
 *   itself uses `useNoScreenCaptureFirst`, which blocks first and opens the sheet after;
 * - iOS: best effort (iOS 13+ hides the content of a screenshot or a recording), and the app switcher
 *   shows the screen blurred;
 * - the browser preview: nothing (a browser cannot stop a capture).
 *
 * Works in Expo Go too (the module is part of it). Several screens may ask at once: each holds its
 * own key, the phone captures again once none holds one.
 */
import * as ScreenCapture from "expo-screen-capture";
import * as Router from "expo-router";
import { useCallback, useEffect, useId, useSyncExternalStore, type EffectCallback } from "react";
import { Platform } from "react-native";

const PHONE = Platform.OS === "android" || Platform.OS === "ios";

function useFocusFromRouter(effect: EffectCallback): void {
  Router.useFocusEffect(effect);
}

function useFocusFromMount(effect: EffectCallback): void {
  useEffect(() => effect(), [effect]);
}

// The screen's focus (Expo Router); a test that mocks expo-router without it gets the mount instead.
const useFocus =
  typeof Router.useFocusEffect === "function" ? useFocusFromRouter : useFocusFromMount;

// iOS: the app switcher's blur, on while at least one screen blocks the capture
let shielded = 0;

function shield(on: boolean): void {
  if (Platform.OS !== "ios") return;
  shielded = Math.max(0, shielded + (on ? 1 : -1));
  const call =
    on && shielded === 1
      ? ScreenCapture.enableAppSwitcherProtectionAsync(0.6)
      : !on && shielded === 0
        ? ScreenCapture.disableAppSwitcherProtectionAsync()
        : null;
  call?.catch(() => undefined);
}

// the keys asked for, and those whose block holds now (the phone answered)
const wanted = new Set<string>();
const held = new Set<string>();
const listeners = new Set<() => void>();

function tell(): void {
  for (const listener of [...listeners]) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Blocks for `key`; says it holds once the phone did it (or refused: the block is best effort). */
function hold(key: string): void {
  wanted.add(key);
  shield(true);
  void ScreenCapture.preventScreenCaptureAsync(key)
    .catch(() => undefined)
    .then(() => {
      if (!wanted.has(key)) return; // let go meanwhile
      held.add(key);
      tell();
    });
}

function release(key: string): void {
  wanted.delete(key);
  shield(false);
  if (held.delete(key)) tell();
  ScreenCapture.allowScreenCaptureAsync(key).catch(() => undefined);
}

/** Blocks screen capture while `active` and the screen has the focus (see the module's comment). */
export function useNoScreenCapture(active: boolean): void {
  const key = `no-capture-${useId()}`;
  useFocus(
    useCallback(() => {
      if (!active || !PHONE) return undefined;
      hold(key);
      return () => release(key);
    }, [active, key]),
  );
}

/**
 * For a sheet that itself shows such things (a buyer's full number and her report): blocks while
 * `active`, and says when the block holds, so the sheet opens only then (on Android a sheet copies
 * the block only when it opens). Off a phone, at once.
 */
export function useNoScreenCaptureFirst(active: boolean): boolean {
  const key = `no-capture-${useId()}`;
  const isHeld = useSyncExternalStore(
    subscribe,
    () => held.has(key),
    () => false,
  );
  useEffect(() => {
    if (!active || !PHONE) return undefined;
    hold(key);
    return () => release(key);
  }, [active, key]);
  return active && (!PHONE || isHeld);
}
