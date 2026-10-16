"use client";

import * as React from "react";
import { createPortal } from "react-dom";

import { useLenis } from "@/components/motion/SmoothScroll";
import { usePresence } from "@/components/motion/usePresence";
import { cn, composeRefs } from "@/lib/utils";

import { Slot } from "./slot";

/**
 * Overlay core shared by `Dialog` and `Sheet` (and any later popover): open state,
 * trigger / close buttons, a portal to <body>, the dimmed backdrop, the focus trap,
 * Escape, backdrop click, body scroll lock and the enter / exit motion. Everything
 * here is headless except the backdrop; the panels give their own classes.
 *
 * Accessibility contract (WAI-ARIA dialog pattern):
 * - the panel has `role="dialog"` (or `alertdialog`), `aria-modal="true"`,
 *   `aria-labelledby` -> the title id, `aria-describedby` -> the description id;
 * - focus moves into the panel on open (`[data-autofocus]`, else the first tabbable
 *   element, else the panel itself), Tab / Shift+Tab cycle inside, focus leaving the
 *   panel is pulled back, and focus returns to the trigger on close;
 * - Escape closes the top-most open layer only; a click on the backdrop closes it
 *   when `dismissible`;
 * - while open, `<body>` does not scroll (scrollbar width compensated), Lenis is
 *   stopped when `SmoothScroll` drives the page, and the panel carries
 *   `data-lenis-prevent` so wheel events scroll the panel, not the page.
 * - motion: the window classes of globals.css "Windows" (`--dur-win` with `--ease-emph` in,
 *   `--dur-win-out` out; the drawers `--dur-drawer`); nothing moves under reduced motion.
 */

/* ------------------------------------------------------------------ */
/* Context                                                             */
/* ------------------------------------------------------------------ */

export interface ModalIds {
  content: string;
  title: string;
  description: string;
}

export interface ModalContextValue {
  open: boolean;
  setOpen: (open: boolean) => void;
  ids: ModalIds;
  /** The element that opened the layer; focus goes back to it on close. */
  triggerRef: React.RefObject<HTMLElement | null>;
}

const ModalContext = React.createContext<ModalContextValue | null>(null);

export function useModalContext(component: string): ModalContextValue {
  const ctx = React.useContext(ModalContext);
  if (!ctx) throw new Error(`<${component}> must be used inside <Dialog> or <Sheet>.`);
  return ctx;
}

export interface ModalRootProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  children?: React.ReactNode;
}

/** Controlled (`open` + `onOpenChange`) or uncontrolled (`defaultOpen`) open state. */
export function ModalRoot({
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  children,
}: ModalRootProps) {
  const baseId = React.useId();
  const [internal, setInternal] = React.useState(defaultOpen);
  const open = openProp ?? internal;
  const triggerRef = React.useRef<HTMLElement | null>(null);

  const setOpen = React.useCallback(
    (next: boolean) => {
      if (openProp === undefined) setInternal(next);
      onOpenChange?.(next);
    },
    [openProp, onOpenChange],
  );

  const ids = React.useMemo<ModalIds>(
    () => ({
      content: `${baseId}-content`,
      title: `${baseId}-title`,
      description: `${baseId}-description`,
    }),
    [baseId],
  );

  const value = React.useMemo(() => ({ open, setOpen, ids, triggerRef }), [open, setOpen, ids]);
  return <ModalContext.Provider value={value}>{children}</ModalContext.Provider>;
}

/* ------------------------------------------------------------------ */
/* Trigger / close                                                     */
/* ------------------------------------------------------------------ */

export interface ModalTriggerProps extends React.ComponentProps<"button"> {
  /** Render the child element (a `Button`, a `Link`) instead of a plain `<button>`. */
  asChild?: boolean;
}

/** Opens the layer; sets `aria-haspopup="dialog"`, `aria-expanded`, `aria-controls`. */
export function ModalTrigger({ asChild = false, onClick, type, ...props }: ModalTriggerProps) {
  const { open, setOpen, ids, triggerRef } = useModalContext("Trigger");
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      ref={(node: HTMLElement | null) => {
        triggerRef.current = node;
      }}
      type={asChild ? undefined : (type ?? "button")}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-controls={open ? ids.content : undefined}
      data-state={open ? "open" : "closed"}
      onClick={(event: React.MouseEvent<HTMLButtonElement>) => {
        onClick?.(event);
        if (!event.defaultPrevented) setOpen(true);
      }}
      {...props}
    />
  );
}

export interface ModalCloseProps extends React.ComponentProps<"button"> {
  asChild?: boolean;
}

/** Closes the layer (any element: the X button, "Annuler", a link). */
export function ModalClose({ asChild = false, onClick, type, ...props }: ModalCloseProps) {
  const { setOpen } = useModalContext("Close");
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      type={asChild ? undefined : (type ?? "button")}
      onClick={(event: React.MouseEvent<HTMLButtonElement>) => {
        onClick?.(event);
        if (!event.defaultPrevented) setOpen(false);
      }}
      {...props}
    />
  );
}

/* ------------------------------------------------------------------ */
/* Small environment hooks                                             */
/* ------------------------------------------------------------------ */

const noopSubscribe = () => () => {};

/** `false` on the server and during hydration, `true` afterwards (portals need a document). */
export function useIsClient(): boolean {
  return React.useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

/** Hydration-safe `matchMedia`: `false` on the server, then the live value. */
export function useMediaQuery(query: string): boolean {
  const subscribe = React.useCallback(
    (onChange: () => void) => {
      if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
      const mq = window.matchMedia(query);
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    [query],
  );
  const getSnapshot = React.useCallback(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
    return window.matchMedia(query).matches;
  }, [query]);
  return React.useSyncExternalStore(subscribe, getSnapshot, () => false);
}

/** Tailwind's `sm` breakpoint: below it the app is "a phone" (bottom sheets, stacked layouts). */
export const PHONE_QUERY = "(max-width: 639px)";

export function useIsPhone(): boolean {
  return useMediaQuery(PHONE_QUERY);
}

/** Writing direction of the document (`dir` on <html>), for motion offsets that CSS logical properties cannot express. */
export function useDirection(): "ltr" | "rtl" {
  return React.useSyncExternalStore(
    noopSubscribe,
    () =>
      typeof document !== "undefined" && document.documentElement.dir === "rtl" ? "rtl" : "ltr",
    () => "ltr",
  );
}

/* ------------------------------------------------------------------ */
/* Layer stack, scroll lock, focus trap                                */
/* ------------------------------------------------------------------ */

// Open layers, bottom to top. Only the top one reacts to Escape and guards focus.
const layerStack: string[] = [];

function pushLayer(id: string) {
  if (!layerStack.includes(id)) layerStack.push(id);
}
function popLayer(id: string) {
  const index = layerStack.indexOf(id);
  if (index >= 0) layerStack.splice(index, 1);
}
function isTopLayer(id: string) {
  return layerStack[layerStack.length - 1] === id;
}

/** The part of a Lenis instance the lock needs (`useLenis()` returns one, or `undefined`). */
interface ScrollDriver {
  stop(): void;
  start(): void;
}

let scrollLocks = 0;
let savedBodyStyle: { overflow: string; paddingRight: string } | null = null;
// The Lenis instance stopped by the first lock; restarted by the last unlock.
let stoppedDriver: ScrollDriver | null = null;

function lockBodyScroll(driver?: ScrollDriver | null) {
  if (typeof document === "undefined") return;
  scrollLocks += 1;
  // `overflow: hidden` does not stop Lenis (it scrolls the window itself from wheel input),
  // so the smooth scroller is paused too. The panel's `data-lenis-prevent` keeps its own
  // wheel scrolling native, which Lenis honours before checking that it is stopped.
  if (driver && !stoppedDriver) {
    driver.stop();
    stoppedDriver = driver;
  }
  if (scrollLocks > 1) return;
  const body = document.body;
  savedBodyStyle = { overflow: body.style.overflow, paddingRight: body.style.paddingRight };
  const scrollbar = window.innerWidth - document.documentElement.clientWidth;
  if (scrollbar > 0) body.style.paddingRight = `${scrollbar}px`;
  body.style.overflow = "hidden";
  body.setAttribute("data-scroll-locked", "");
}

function unlockBodyScroll() {
  if (typeof document === "undefined" || scrollLocks === 0) return;
  scrollLocks -= 1;
  if (scrollLocks > 0) return;
  const body = document.body;
  body.style.overflow = savedBodyStyle?.overflow ?? "";
  body.style.paddingRight = savedBodyStyle?.paddingRight ?? "";
  body.removeAttribute("data-scroll-locked");
  savedBodyStyle = null;
  stoppedDriver?.start();
  stoppedDriver = null;
}

/**
 * Locks page scrolling while `active` (reference counted across layers): `<body>` gets
 * `overflow: hidden` with the scrollbar width compensated, and the Lenis smooth scroller
 * (when `SmoothScroll` is mounted above) is stopped until the last layer unlocks.
 */
export function useScrollLock(active: boolean) {
  const lenis = useLenis();
  React.useEffect(() => {
    if (!active) return;
    lockBodyScroll(lenis);
    return unlockBodyScroll;
  }, [active, lenis]);
}

const TABBABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  "iframe",
  "audio[controls]",
  "video[controls]",
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]:not([tabindex="-1"])',
].join(",");

/** Elements a Tab press can reach inside `root` (no layout check: jsdom has none). */
export function getTabbable(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(TABBABLE_SELECTOR)).filter(
    (el) =>
      !el.closest("[hidden]") &&
      el.getAttribute("aria-hidden") !== "true" &&
      !el.hasAttribute("data-focus-guard"),
  );
}

export interface FocusTrapOptions {
  /** Where to put focus on open; default: `[data-autofocus]`, else the first tabbable, else the container. */
  initialFocus?: React.RefObject<HTMLElement | null> | (() => HTMLElement | null);
  /** Give focus back to the previously focused element on close (default true). */
  returnFocus?: boolean;
  /** Element to return focus to instead of `document.activeElement` at open time. */
  returnFocusTo?: React.RefObject<HTMLElement | null>;
}

/**
 * Traps keyboard focus inside `containerRef` while `active`: moves focus in on
 * activation, cycles Tab / Shift+Tab, pulls focus back when it leaves (top layer
 * only), and restores the previous focus on deactivation.
 */
export function useFocusTrap(
  containerRef: React.RefObject<HTMLElement | null>,
  active: boolean,
  layerId: string,
  options: FocusTrapOptions = {},
) {
  const { initialFocus, returnFocus = true, returnFocusTo } = options;
  // Latest options for the listeners, updated after each render (never during it).
  const optionsRef = React.useRef({ initialFocus, returnFocus, returnFocusTo });
  React.useEffect(() => {
    optionsRef.current = { initialFocus, returnFocus, returnFocusTo };
  });

  React.useEffect(() => {
    if (!active) return;
    const container = containerRef.current;
    if (!container) return;
    const previous = document.activeElement as HTMLElement | null;
    pushLayer(layerId);

    const focusInitial = () => {
      const opts = optionsRef.current;
      const wanted =
        typeof opts.initialFocus === "function"
          ? opts.initialFocus()
          : (opts.initialFocus?.current ?? null);
      const target =
        wanted ??
        container.querySelector<HTMLElement>("[data-autofocus]") ??
        getTabbable(container)[0] ??
        container;
      target.focus({ preventScroll: true });
    };
    // The panel is mounted by a portal in the same commit: focus once it is painted.
    const raf = requestAnimationFrame(focusInitial);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || !isTopLayer(layerId)) return;
      const tabbable = getTabbable(container);
      if (tabbable.length === 0) {
        event.preventDefault();
        container.focus();
        return;
      }
      const first = tabbable[0];
      const last = tabbable[tabbable.length - 1];
      const current = document.activeElement as HTMLElement | null;
      if (event.shiftKey) {
        if (current === first || !container.contains(current)) {
          event.preventDefault();
          last.focus();
        }
      } else if (current === last || !container.contains(current)) {
        event.preventDefault();
        first.focus();
      }
    };

    const onFocusIn = (event: FocusEvent) => {
      if (!isTopLayer(layerId)) return;
      const target = event.target as Node | null;
      if (target && !container.contains(target)) {
        (getTabbable(container)[0] ?? container).focus({ preventScroll: true });
      }
    };

    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("focusin", onFocusIn);

    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("focusin", onFocusIn);
      popLayer(layerId);
      const opts = optionsRef.current;
      if (!opts.returnFocus) return;
      const back = opts.returnFocusTo?.current ?? previous;
      if (back && back.isConnected && typeof back.focus === "function") {
        back.focus({ preventScroll: true });
      }
    };
  }, [active, containerRef, layerId]);
}

/** Calls `onEscape` on Escape while `active`, for the top-most layer only. */
export function useEscape(
  active: boolean,
  layerId: string,
  onEscape: (event: KeyboardEvent) => void,
) {
  const handlerRef = React.useRef(onEscape);
  React.useEffect(() => {
    handlerRef.current = onEscape;
  });
  React.useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || !isTopLayer(layerId)) return;
      handlerRef.current(event);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [active, layerId]);
}

/* ------------------------------------------------------------------ */
/* Portal + backdrop + animated panel                                  */
/* ------------------------------------------------------------------ */

export interface PortalProps {
  children: React.ReactNode;
  /** Mount point (default `document.body`). */
  container?: Element | null;
}

/** Renders children at the end of <body> (nothing on the server). */
export function Portal({ children, container }: PortalProps) {
  const isClient = useIsClient();
  if (!isClient) return null;
  return createPortal(children, container ?? document.body);
}

/**
 * How a layer opens and closes: one of the window classes of globals.css "Windows" (the same
 * motion as every window of the features). `dialog` grows from 97 % rising a few px, the
 * drawers slide from their edge (start / end flip in Arabic), `sheet` slides up, `popover`
 * grows from its trigger's side, `none` only shows and goes.
 */
export type ModalMotion = "dialog" | "drawer-start" | "drawer-end" | "sheet" | "popover" | "none";

export const MODAL_MOTION_CLASS: Record<ModalMotion, string> = {
  dialog: "tl-win",
  "drawer-start": "tl-drawer-start",
  "drawer-end": "tl-drawer-end",
  sheet: "tl-sheet",
  popover: "tl-popover",
  none: "",
};

export interface ModalLayerProps extends Omit<React.ComponentProps<"div">, "role" | "children"> {
  /** `dialog` (default) or `alertdialog` (a decision the user must take). */
  role?: "dialog" | "alertdialog";
  /** Escape and backdrop click close the layer (default true). `false` = the user must use a button. */
  dismissible?: boolean;
  /** How the panel opens and closes (default `dialog`); the backdrop always fades. */
  motion?: ModalMotion;
  /** Class of the fixed positioning box that centres / anchors the panel. */
  frameClassName?: string;
  /** Class of the backdrop. */
  backdropClassName?: string;
  /** Extra focus options. */
  focus?: FocusTrapOptions;
  /** Keep the page scrollable behind the layer (default: locked). */
  lockScroll?: boolean;
  /** Called on Escape (after the close, unless `event.preventDefault()`). */
  onEscapeKeyDown?: (event: KeyboardEvent) => void;
  children?: React.ReactNode;
}

/**
 * The layer: backdrop + frame + the panel element (`role="dialog"`, focus-trapped, labelled by
 * the context ids). Dialog / Sheet pass the panel classes and their `motion`; the panel's
 * `ref` is forwarded (React 19 prop). Closing, it stays on screen for its exit (`usePresence`:
 * `data-presence="exit"`, inert, hidden from screen readers) while focus is already back on the
 * trigger and the page scrolls again.
 */
export function ModalLayer({
  role = "dialog",
  dismissible = true,
  motion = "dialog",
  frameClassName,
  backdropClassName,
  className,
  focus,
  lockScroll = true,
  onEscapeKeyDown,
  children,
  ref,
  ...props
}: ModalLayerProps) {
  const { open, setOpen, ids, triggerRef } = useModalContext("Content");
  const panelRef = React.useRef<HTMLDivElement | null>(null);
  const presence = usePresence(open);
  const layerId = ids.content;

  useScrollLock(open && lockScroll);
  useFocusTrap(panelRef, open, layerId, { returnFocusTo: triggerRef, ...focus });
  useEscape(open, layerId, (event) => {
    onEscapeKeyDown?.(event);
    if (event.defaultPrevented || !dismissible) return;
    event.preventDefault();
    setOpen(false);
  });

  if (!presence.mounted) return null;

  return (
    <Portal>
      <div {...presence.props} data-slot="modal-root" className="contents">
        <div
          aria-hidden="true"
          data-slot="modal-backdrop"
          className={cn("tl-backdrop fixed inset-0 z-50 bg-bg/70 backdrop-blur-[6px]", backdropClassName)}
        />
        <div
          data-slot="modal-frame"
          className={cn("fixed inset-0 z-50 flex", frameClassName)}
          onPointerDown={(event) => {
            // A press that starts on the frame itself (outside the panel) dismisses.
            if (dismissible && event.target === event.currentTarget) setOpen(false);
          }}
        >
          <div
            ref={composeRefs(panelRef, ref)}
            role={role}
            aria-modal="true"
            id={ids.content}
            aria-labelledby={props["aria-label"] ? undefined : ids.title}
            aria-describedby={ids.description}
            tabIndex={-1}
            data-slot="modal-panel"
            data-state={presence.exiting ? "closed" : "open"}
            data-lenis-prevent=""
            className={cn(MODAL_MOTION_CLASS[motion], "relative outline-none", className)}
            {...props}
          >
            {children}
          </div>
        </div>
      </div>
    </Portal>
  );
}
