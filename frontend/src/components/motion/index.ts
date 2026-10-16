export { setReducedMotion, usePrefersReducedMotion } from "./usePrefersReducedMotion";

export { SmoothScroll, MotionProvider, useLenis, LENIS_DEFAULTS } from "./SmoothScroll";
export type { SmoothScrollProps, MotionProviderProps } from "./SmoothScroll";

export { ScrollProgress } from "./ScrollProgress";
export type { ScrollProgressProps } from "./ScrollProgress";

export { NavigationPendingLine } from "./NavigationPendingLine";
export type { NavigationPendingLineProps } from "./NavigationPendingLine";

export { FramePart, PageTransition, SharedElement } from "./PageTransition";
export type { FramePartProps, PageTransitionProps, SharedElementProps } from "./PageTransition";
// From the plain module, not through the client components: server code reads the strings.
export {
  FOOTER_TRANSITION_NAME,
  GLIDE_CLASS,
  GUIDE_TRANSITION_NAME,
  HEADER_TRANSITION_NAME,
  MORPH_CLASS,
  PAGE_TRANSITION_CLASS,
  SHARED_ELEMENTS,
  STILL_CLASS,
  STILL_PARTS,
  TAB_INK_NAME,
  morphClass,
  stillPart,
} from "./viewTransitions";
export type { MorphKind, SharedElementName, StillPartName } from "./viewTransitions";

export { Reveal } from "./Reveal";
export type { RevealProps } from "./Reveal";
// From the plain module, not through the client `Reveal`: server components read the numbers.
export { REVEAL_Y, REVEAL_DURATION, REVEAL_STEP, REVEAL_EASE } from "./timing";

export { DUR_WIN, DUR_WIN_OUT, EASE_EMPH, EASE_EXIT, EASE_OUT } from "./easing";

export { usePresence, usePresentValue, WINDOW_CLASSES, PRESENCE_MAX_EXIT_MS } from "./usePresence";
export type {
  PresenceProps as PresenceLayerProps,
  PresenceState,
  PresentValue,
  WindowClass,
} from "./usePresence";
export { Presence } from "./Presence";
export type { PresenceProps } from "./Presence";
export { TabInk, ACTIVE_TAB_SELECTOR } from "./TabInk";
export type { TabInkProps } from "./TabInk";

export { Stagger, StaggerItem } from "./Stagger";
export type { StaggerProps, StaggerItemProps } from "./Stagger";

export { Parallax } from "./Parallax";
export type { ParallaxProps } from "./Parallax";

export { Spotlight } from "./Spotlight";
export type { SpotlightProps, SpotlightTag } from "./Spotlight";

export { CountUp } from "./CountUp";
export type { CountUpProps } from "./CountUp";

export { Typewriter, useTypewriter, TYPEWRITER_TICK_MS, TYPEWRITER_HOLD_MS } from "./Typewriter";
export type {
  TypewriterProps,
  TypewriterOptions,
  TypewriterState,
  TypewriterPhase,
} from "./Typewriter";

export { DrawPath, DrawIcon, AnimatedCheck, AnimatedShieldCheck, ICON_PATHS } from "./AnimatedIcon";
export type {
  DrawPathProps,
  DrawIconProps,
  AnimatedCheckProps,
  AnimatedShieldCheckProps,
  DrawTrigger,
} from "./AnimatedIcon";

export { MOTION_TAGS, MOTION_TAG_NAMES } from "./motionTag";
export type { MotionTagProps, MotionTagComponent, MotionTagName } from "./motionTag";

export type { CSSVarStyle } from "@/lib/css-vars";
