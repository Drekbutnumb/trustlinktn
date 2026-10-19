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

const ViewTransition: React.ComponentType<ViewTransitionProps> =
  (React as { ViewTransition?: React.ComponentType<ViewTransitionProps> }).ViewTransition ??
  function NoViewTransition({ children }: ViewTransitionProps) {
    return <>{children}</>;
  };

export interface PageTransitionProps {
  children: ReactNode;
}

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
  name: SharedElementName;
  kind: MorphKind;
  children: ReactNode;
}

export function SharedElement({ name, kind, children }: SharedElementProps) {
  const reduced = usePrefersReducedMotion();
  return (
    <ViewTransition name={name} share={reduced ? "none" : morphClass(kind)} default="none">
      {children}
    </ViewTransition>
  );
}

export interface FramePartProps {
  name: StillPartName | typeof TAB_INK_NAME;
  children: ReactNode;
}

export function FramePart({ name, children }: FramePartProps) {
  const reduced = usePrefersReducedMotion();
  const share = reduced ? "none" : name === TAB_INK_NAME ? GLIDE_CLASS : STILL_CLASS;
  return (
    <ViewTransition name={name} share={share} default="none">
      {children}
    </ViewTransition>
  );
}
