"use client";

import * as React from "react";
import type { ReactNode, ViewTransitionProps } from "react";

import { usePrefersReducedMotion } from "./usePrefersReducedMotion";
import {
  GLIDE_CLASS,
  morphClass,
  PAGE_TRANSITION_CLASS,
  STILL_CLASS,
  TAB_INK_NAME,
  type MorphKind,
  type SharedElementName,
  type StillPartName,
} from "./viewTransitions";

/**
 * React's `<ViewTransition>`: it ships in the canary React that Next's App Router bundles (no
 * flag needed). The npm React that Vitest loads has none: there the children render as they are.
 * Browsers without the View Transitions API switch pages instantly; nothing else changes.
 */
const ViewTransition: React.ComponentType<ViewTransitionProps> =
  (React as { ViewTransition?: React.ComponentType<ViewTransitionProps> }).ViewTransition ??
  function NoViewTransition({ children }: ViewTransitionProps) {
    return <>{children}</>;
  };

export interface PageTransitionProps {
  /** The page's root element (`<main>`): its box is what crossfades. */
  children: ReactNode;
}

/**
 * Wrap a page's content (in its `page.tsx`, not in a layout: a layout stays mounted, so it
 * never enters or exits). On a navigation the old page fades out rising by `--page-rise`, the
 * new one fades in rising into place (`--dur-page`, `--ease-out`); the header, named apart,
 * stays still. Updates inside the page never animate (`default="none"`). Under reduced motion
 * nothing is animated, the page switches at once.
 */
export function PageTransition({ children }: PageTransitionProps) {
  const reduced = usePrefersReducedMotion();
  const animation = reduced ? "none" : PAGE_TRANSITION_CLASS;
  return (
    <ViewTransition enter={animation} exit={animation} default="none">
      {children}
    </ViewTransition>
  );
}

export interface SharedElementProps {
  /** One of `SHARED_ELEMENTS`: the element of the other page with the same name. */
  name: SharedElementName;
  /** `trigger` for the small control, `panel` for the big surface (see `MorphKind`). */
  kind: MorphKind;
  /** One element (its first DOM node carries the name during the transition). */
  children: ReactNode;
}

/**
 * An element that morphs into the element of the next page carrying the same `name` (position,
 * size, then a crossfade of the two pictures: `.tl-morph` in globals.css). Only when both are
 * on the two pages of one navigation; otherwise it moves with its page like any other content.
 * Under reduced motion it never morphs.
 */
export function SharedElement({ name, kind, children }: SharedElementProps) {
  const reduced = usePrefersReducedMotion();
  return (
    <ViewTransition name={name} share={reduced ? "none" : morphClass(kind)} default="none">
      {children}
    </ViewTransition>
  );
}

export interface FramePartProps {
  /** One of `STILL_PARTS` (a part that stays still), or `TAB_INK_NAME` (the active tab's underline). */
  name: StillPartName | typeof TAB_INK_NAME;
  /** One element (its first DOM node carries the name during the transition). */
  children: ReactNode;
}

/**
 * A part of the frame drawn by each page (the title row and its controls, the tab rows of "Ma
 * boutique" and of the moderation): when the old page and the new one both have it, it stays
 * still while the content under it changes (`.tl-still` in globals.css), and the active tab's
 * underline glides to the new tab (`.tl-glide`). With no partner on the other page it moves with
 * its page. Named only during the transition (React), never a layer of its own otherwise.
 */
export function FramePart({ name, children }: FramePartProps) {
  const reduced = usePrefersReducedMotion();
  const share = reduced ? "none" : name === TAB_INK_NAME ? GLIDE_CLASS : STILL_CLASS;
  return (
    <ViewTransition name={name} share={share} default="none">
      {children}
    </ViewTransition>
  );
}
