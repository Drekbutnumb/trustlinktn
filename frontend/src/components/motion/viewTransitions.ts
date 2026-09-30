/**
 * Names of the page transitions (browser View Transitions driven by React's `<ViewTransition>`).
 * The CSS that animates them is in src/app/globals.css ("Page transitions").
 *
 * Plain module (no "use client"), like `easing.ts`: server code can read the strings too.
 */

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
