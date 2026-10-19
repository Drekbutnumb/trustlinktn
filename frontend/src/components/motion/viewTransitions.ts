import type { CSSProperties } from "react";

export const PAGE_TRANSITION_CLASS = "tl-page";

export const MORPH_CLASS = "tl-morph";

export type MorphKind = "trigger" | "panel";

export function morphClass(kind: MorphKind): string {
  return `${MORPH_CLASS} ${MORPH_CLASS}-${kind}`;
}

export const SHARED_ELEMENTS = {
  signUpCard: "tl-signup-card",
} as const;

export type SharedElementName = (typeof SHARED_ELEMENTS)[keyof typeof SHARED_ELEMENTS];

export const HEADER_TRANSITION_NAME = "tl-header";

export const FOOTER_TRANSITION_NAME = "tl-footer";

export const GUIDE_TRANSITION_NAME = "tl-guide";

export const STILL_CLASS = "tl-still";

export const GLIDE_CLASS = "tl-glide";

export const STILL_PARTS = {
  rail: "tl-rail",
  tabBar: "tl-tabbar",
  titleBar: "tl-titlebar",
  controls: "tl-controls",
  toolbar: "tl-toolbar",
  subNav: "tl-subnav",
  assistant: "tl-assistant",
} as const;

export type StillPartName = (typeof STILL_PARTS)[keyof typeof STILL_PARTS];

export function stillPart(name: StillPartName): CSSProperties {
  return { viewTransitionName: name, viewTransitionClass: STILL_CLASS } as CSSProperties;
}

export const TAB_INK_NAME = "tl-tab-ink";
