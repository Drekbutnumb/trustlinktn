"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";

export const WINDOW_CLASSES = [
  "tl-backdrop",
  "tl-win",
  "tl-drawer-start",
  "tl-drawer-end",
  "tl-sheet",
  "tl-popover",
  "tl-fade",
] as const;

export type WindowClass = (typeof WINDOW_CLASSES)[number];

const WINDOW_SELECTOR = WINDOW_CLASSES.map((name) => `.${name}`).join(",");

export const PRESENCE_MAX_EXIT_MS = 500;

function timeLeft(running: Animation[]): number | null {
  let left = 0;
  for (const animation of running) {
    const timing = animation.effect?.getComputedTiming?.();
    const end = Number(timing?.endTime);
    const now = Number(animation.currentTime ?? 0);
    if (!Number.isFinite(end) || !Number.isFinite(now)) return null;
    left = Math.max(left, end - now);
  }
  return left;
}

export interface PresenceProps {
  ref: (node: HTMLElement | null) => void;
  "data-presence": "enter" | "exit";
  inert?: boolean;
  "aria-hidden"?: true;
}

export interface PresenceState {
  mounted: boolean;
  exiting: boolean;
  props: PresenceProps;
}

function exitTransitions(root: HTMLElement | null): Animation[] {
  if (!root || typeof root.getAnimations !== "function") return [];
  return root.getAnimations({ subtree: true }).filter((animation) => {
    if (animation.playState === "finished" || animation.playState === "idle") return false;
    const target = (animation.effect as KeyframeEffect | null)?.target;
    return target instanceof Element && target.matches(WINDOW_SELECTOR);
  });
}

export function usePresence(open: boolean): PresenceState {
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  const exiting = mounted && !open;
  const nodeRef = useRef<HTMLElement | null>(null);
  const ref = useCallback((node: HTMLElement | null) => {
    nodeRef.current = node;
  }, []);

  useLayoutEffect(() => {
    if (!exiting) return;
    const running = exitTransitions(nodeRef.current);
    if (running.length === 0) {
      setMounted(false);
      return;
    }
    let live = true;
    const done = () => {
      if (!live) return;
      live = false;
      setMounted(false);
    };
    let timer = 0;
    const arm = () => {
      const left = timeLeft(running);
      timer = window.setTimeout(
        () => (running.some((a) => a.playState === "paused") ? arm() : done()),
        left === null ? PRESENCE_MAX_EXIT_MS : left + 50,
      );
    };
    arm();
    void Promise.allSettled(running.map((animation) => animation.finished)).then(done);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [exiting]);

  const props: PresenceProps = exiting
    ? { ref, "data-presence": "exit", inert: true, "aria-hidden": true }
    : { ref, "data-presence": "enter" };
  return { mounted: mounted || open, exiting, props };
}

export interface PresentValue<T> extends PresenceState {
  value: T | undefined;
}

export function usePresentValue<T>(value: T | null | undefined | false): PresentValue<T> {
  const open = value !== null && value !== undefined && value !== false;
  const [kept, setKept] = useState<{ value: T } | null>(open ? { value: value as T } : null);
  if (open && (kept === null || !Object.is(kept.value, value))) setKept({ value: value as T });
  const presence = usePresence(open);
  return { ...presence, value: open ? (value as T) : presence.mounted ? kept?.value : undefined };
}
