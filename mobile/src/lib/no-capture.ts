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

const useFocus =
  typeof Router.useFocusEffect === "function" ? useFocusFromRouter : useFocusFromMount;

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

function hold(key: string): void {
  wanted.add(key);
  shield(true);
  void ScreenCapture.preventScreenCaptureAsync(key)
    .catch(() => undefined)
    .then(() => {
      if (!wanted.has(key)) return;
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
