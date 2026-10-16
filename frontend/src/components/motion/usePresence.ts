"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";

/**
 * The window classes of globals.css "Windows": the elements whose closing transition a layer
 * waits for before it leaves the page (`tl-backdrop`, `tl-win`, `tl-drawer-*`, `tl-sheet`,
 * `tl-popover`, `tl-fade`). Kept in step with the CSS by `__tests__/presence.test.tsx`.
 */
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

/**
 * How long a closing layer waits for a transition whose end it cannot read (ms). Otherwise it
 * waits for the end the transitions announce (plus a frame or two), whatever their promise does.
 */
export const PRESENCE_MAX_EXIT_MS = 500;

/** Milliseconds until the last of `running` ends (`null`: unknown). */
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

/** What `usePresence` gives the layer's root: spread it on the element (`{...menu.props}`). */
export interface PresenceProps {
  /** Its element (to compose with an own ref: `ref={composeRefs(own, menu.props.ref)}`). */
  ref: (node: HTMLElement | null) => void;
  /** `exit` while closing: the CSS plays the window's closing transition. */
  "data-presence": "enter" | "exit";
  /** While closing: no focus, no clicks, gone for screen readers (it is leaving). */
  inert?: boolean;
  "aria-hidden"?: true;
}

export interface PresenceState {
  /** Render the layer: from the moment it opens until its closing transition ended. */
  mounted: boolean;
  /** Closing: still on screen, playing its exit (`props` says so to the CSS). */
  exiting: boolean;
  /** For the layer's root (the element itself or a `display: contents` box around it). */
  props: PresenceProps;
}

/** The closing transitions running in `root` (itself included) on a window class. */
function exitTransitions(root: HTMLElement | null): Animation[] {
  if (!root || typeof root.getAnimations !== "function") return [];
  // getAnimations() flushes the styles first: the transitions that data-presence="exit" just
  // started are in the list.
  return root.getAnimations({ subtree: true }).filter((animation) => {
    if (animation.playState === "finished" || animation.playState === "idle") return false;
    const target = (animation.effect as KeyframeEffect | null)?.target;
    return target instanceof Element && target.matches(WINDOW_SELECTOR);
  });
}

/**
 * Keeps a layer (a dialog, a drawer, a menu) mounted while it plays its closing transition,
 * then unmounts it. Opening needs nothing: the window classes animate from `@starting-style`.
 *
 *   const menu = usePresence(open);
 *   {menu.mounted ? (
 *     <div {...menu.props} role="menu" className="tl-popover tl-origin-top-end">…</div>
 *   ) : null}
 *
 * Closing sets `data-presence="exit"` (plus `inert` and `aria-hidden`), waits for the running
 * transitions on the window classes inside the root (until the end they announce), then
 * unmounts. Reopened while it closes, it turns back where it is (the same element stays).
 * Nothing runs (reduced motion, no Web Animations API as in jsdom): it unmounts at once.
 */
export function usePresence(open: boolean): PresenceState {
  const [mounted, setMounted] = useState(open);
  // Opening shows the layer in the same render (adjusting state while rendering, no effect).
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
      // Nothing to wait for: gone before the browser paints the closed state.
      setMounted(false);
      return;
    }
    let live = true;
    const done = () => {
      if (!live) return;
      live = false;
      setMounted(false);
    };
    // The transitions' promises end it; a timer makes sure it ends even when one never settles
    // (a transition paused, as in the browser's animation inspector, holds it a little longer).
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
  /** The value the layer opened with, kept while it closes (`undefined` once it is gone). */
  value: T | undefined;
}

/**
 * `usePresence` for a layer that opens with a value and draws from it (a menu with several
 * views: `menu` / `report` / `hide`, a product id): while it closes, `value` is still the last
 * one, so the layer leaves as it was instead of emptying first.
 * `value` must be stable (state), not an object made again at every render.
 */
export function usePresentValue<T>(value: T | null | undefined | false): PresentValue<T> {
  const open = value !== null && value !== undefined && value !== false;
  const [kept, setKept] = useState<{ value: T } | null>(open ? { value: value as T } : null);
  // Adjusting state while rendering (no effect): the last value it was open with.
  if (open && (kept === null || !Object.is(kept.value, value))) setKept({ value: value as T });
  const presence = usePresence(open);
  return { ...presence, value: open ? (value as T) : presence.mounted ? kept?.value : undefined };
}
