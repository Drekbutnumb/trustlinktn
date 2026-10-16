/**
 * Names of the page transitions (browser View Transitions driven by React's `<ViewTransition>`).
 * The CSS that animates them is in src/app/globals.css ("Page transitions").
 *
 * Plain module (no "use client"), like `easing.ts`: server code can read the strings too.
 */
import type { CSSProperties } from "react";

/** `view-transition-class` of a page's content: crossfade + rise (`PageTransition`). */
export const PAGE_TRANSITION_CLASS = "tl-page";

/** `view-transition-class` of a shared element that morphs across pages (`SharedElement`). */
export const MORPH_CLASS = "tl-morph";

/**
 * What a shared element is, which decides how the morph draws when it is the one arriving
 * (the browser styles the pair with the classes of the new element):
 * - `trigger`: a small control (the header button); a big panel closes into it;
 * - `panel`: a big surface (the sign-up card); a small trigger opens into it.
 */
export type MorphKind = "trigger" | "panel";

/** The `share` class list of a shared element of that kind: `tl-morph tl-morph-<kind>`. */
export function morphClass(kind: MorphKind): string {
  return `${MORPH_CLASS} ${MORPH_CLASS}-${kind}`;
}

/**
 * `view-transition-name` of each shared element: the element of the old page and the one of the
 * new page that carry the same name morph into each other. One name, one element on screen.
 */
export const SHARED_ELEMENTS = {
  /** The header's "Créer un compte" button (landing) -> the first card of the sign-up page. */
  signUpCard: "tl-signup-card",
} as const;

export type SharedElementName = (typeof SHARED_ELEMENTS)[keyof typeof SHARED_ELEMENTS];

/**
 * `view-transition-name` of the site header: it stays still while the page under it changes
 * (set on the `<header>` itself, not through React: the header lives in the layout).
 */
export const HEADER_TRANSITION_NAME = "tl-header";

/**
 * `view-transition-name` of the site footer (also in the layout): it fades in with the new page,
 * so the old page never fades out over it.
 */
export const FOOTER_TRANSITION_NAME = "tl-footer";

/**
 * `view-transition-name` of the guide "Premiers pas"'s layer (the dimmed page, the lit part, the
 * popover): it stays live above the pages while the guide takes her from one to the next, so
 * the new page never shows undimmed for the length of the transition.
 */
export const GUIDE_TRANSITION_NAME = "tl-guide";

/**
 * `view-transition-class` of the parts of the signed-in frame that stay still while the page under
 * them changes (globals.css `.tl-still`): the new part shows at once, the old one is not drawn,
 * above the page content. A part with no partner on the other page comes and goes with the page.
 *
 * Two ways to be one: the parts that live in the layout and are already their own layer (the left
 * menu, the phone's bottom bar, the assistant's button: sticky or fixed) carry the name for good
 * (`stillPart()`); the parts drawn by each page (the title row, the tab rows) are `<FramePart>`
 * (PageTransition.tsx): React names them only while a page changes, so they never become a
 * stacking context that would trap their own popovers (the bell, the search) under the page.
 */
export const STILL_CLASS = "tl-still";

/** `view-transition-class` of the tab underline gliding from the old page's tab to the new one's. */
export const GLIDE_CLASS = "tl-glide";

/** `view-transition-name` of each still part (one mounted element per name). */
export const STILL_PARTS = {
  /** The left menu (shell `Rail`). */
  rail: "tl-rail",
  /** The phone's bottom bar (shell `AppTabBar`). */
  tabBar: "tl-tabbar",
  /** The title row of an app page with its controls (shell `AppPage`). */
  titleBar: "tl-titlebar",
  /** The controls of an app page (shell `AppPage`): on top of the right column when the page has
   * one, else at the end of the title row; one named copy per page. */
  controls: "tl-controls",
  /** The toolbar of "Ma boutique" (search, new product, new order). */
  toolbar: "tl-toolbar",
  /** The tab row of "Ma boutique" and of the moderation. */
  subNav: "tl-subnav",
  /** The assistant's round button (fixed: the page content would cover it while it moves). */
  assistant: "tl-assistant",
} as const;

export type StillPartName = (typeof STILL_PARTS)[keyof typeof STILL_PARTS];

/** The inline style that makes a layout element (sticky or fixed) a still part of the frame. */
export function stillPart(name: StillPartName): CSSProperties {
  return { viewTransitionName: name, viewTransitionClass: STILL_CLASS } as CSSProperties;
}

/**
 * `view-transition-name` of the active tab's underline in a tab row whose tabs are pages ("Ma
 * boutique", the moderation; `<FramePart>`): the old page's underline glides to the new tab.
 */
export const TAB_INK_NAME = "tl-tab-ink";
