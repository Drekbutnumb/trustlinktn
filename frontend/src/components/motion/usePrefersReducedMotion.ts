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

/*
 * Hidden override (no UI): open any page once with `?motion=on` (animations on even when
 * the OS asks for reduced motion), `?motion=off`, or `?motion=auto` (back to the OS).
 * Remembered in localStorage and mirrored as `data-motion` on <html> for the CSS
 * (globals.css `motion-reduce` variant and the `@media (prefers-reduced-motion)` blocks).
 */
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

/**
 * `true` when the visitor asked the OS for reduced motion.
 *
 * Hydration-safe: the server and the first client render both return
 * `false` (so the markup matches), then the real preference is applied
 * right after hydration and followed live if it changes. Every component
 * in `src/components/motion` uses this to switch itself off.
 */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** The visible switch of Paramètres ("Réduire les animations"): `true` reduces, `false` keeps the
 * animations, `null` follows the OS again. Same storage as the hidden `?motion=` override. */
export function setReducedMotion(reduce: boolean | null): void {
  override = reduce === null ? null : reduce ? "off" : "on";
  try {
    if (override) window.localStorage.setItem(STORAGE_KEY, override);
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // private window: this visit only
  }
  if (override) document.documentElement.dataset.motion = override;
  else delete document.documentElement.dataset.motion;
  for (const fn of listeners) fn();
}
