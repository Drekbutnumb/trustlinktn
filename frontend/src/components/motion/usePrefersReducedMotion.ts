"use client";

import { useSyncExternalStore } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";

function mediaQuery(): MediaQueryList | null {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return null;
  }
  return window.matchMedia(QUERY);
}

const listeners = new Set<() => void>();

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  const mq = mediaQuery();
  mq?.addEventListener("change", onChange);
  return () => {
    listeners.delete(onChange);
    mq?.removeEventListener("change", onChange);
  };
}

const STORAGE_KEY = "tl-motion";
type MotionOverride = "on" | "off" | null;
let override: MotionOverride = null;

function initOverride(): void {
  if (typeof window === "undefined") return;
  try {
    const asked = new URLSearchParams(window.location.search).get("motion");
    if (asked === "on" || asked === "off") window.localStorage.setItem(STORAGE_KEY, asked);
    else if (asked === "auto") window.localStorage.removeItem(STORAGE_KEY);
    const saved = window.localStorage.getItem(STORAGE_KEY);
    override = saved === "on" || saved === "off" ? saved : null;
  } catch {
    override = null;
  }
  if (override) document.documentElement.dataset.motion = override;
  else delete document.documentElement.dataset.motion;
}
initOverride();

function getSnapshot(): boolean {
  if (override === "on") return false;
  if (override === "off") return true;
  return mediaQuery()?.matches ?? false;
}

function getServerSnapshot(): boolean {
  return false;
}

export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function setReducedMotion(reduce: boolean | null): void {
  override = reduce === null ? null : reduce ? "off" : "on";
  try {
    if (override) window.localStorage.setItem(STORAGE_KEY, override);
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {}
  if (override) document.documentElement.dataset.motion = override;
  else delete document.documentElement.dataset.motion;
  for (const fn of listeners) fn();
}
