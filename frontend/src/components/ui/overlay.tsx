"use client";

import * as React from "react";
import { createPortal } from "react-dom";

import { useLenis } from "@/components/motion/SmoothScroll";
import { usePresence } from "@/components/motion/usePresence";
import { cn, composeRefs } from "@/lib/utils";

import { Slot } from "./slot";

export interface ModalIds {
  content: string;
  title: string;
  description: string;
}

export interface ModalContextValue {
  open: boolean;
  setOpen: (open: boolean) => void;
  ids: ModalIds;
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

export interface ModalTriggerProps extends React.ComponentProps<"button"> {
  asChild?: boolean;
}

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

const noopSubscribe = () => () => {};

export function useIsClient(): boolean {
  return React.useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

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

export const PHONE_QUERY = "(max-width: 639px)";

export function useIsPhone(): boolean {
  return useMediaQuery(PHONE_QUERY);
}

export function useDirection(): "ltr" | "rtl" {
  return React.useSyncExternalStore(
    noopSubscribe,
    () =>
      typeof document !== "undefined" && document.documentElement.dir === "rtl" ? "rtl" : "ltr",
    () => "ltr",
  );
}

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

interface ScrollDriver {
  stop(): void;
  start(): void;
}

let scrollLocks = 0;
let savedBodyStyle: { overflow: string; paddingRight: string } | null = null;
let stoppedDriver: ScrollDriver | null = null;

function lockBodyScroll(driver?: ScrollDriver | null) {
  if (typeof document === "undefined") return;
  scrollLocks += 1;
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

export function getTabbable(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(TABBABLE_SELECTOR)).filter(
    (el) =>
      !el.closest("[hidden]") &&
      el.getAttribute("aria-hidden") !== "true" &&
      !el.hasAttribute("data-focus-guard"),
  );
}

export interface FocusTrapOptions {
  initialFocus?: React.RefObject<HTMLElement | null> | (() => HTMLElement | null);
  returnFocus?: boolean;
  returnFocusTo?: React.RefObject<HTMLElement | null>;
}

export function useFocusTrap(
  containerRef: React.RefObject<HTMLElement | null>,
  active: boolean,
  layerId: string,
  options: FocusTrapOptions = {},
) {
  const { initialFocus, returnFocus = true, returnFocusTo } = options;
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

export interface PortalProps {
  children: React.ReactNode;
  container?: Element | null;
}

export function Portal({ children, container }: PortalProps) {
  const isClient = useIsClient();
  if (!isClient) return null;
  return createPortal(children, container ?? document.body);
}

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
  role?: "dialog" | "alertdialog";
  dismissible?: boolean;
  motion?: ModalMotion;
  frameClassName?: string;
  backdropClassName?: string;
  focus?: FocusTrapOptions;
  lockScroll?: boolean;
  onEscapeKeyDown?: (event: KeyboardEvent) => void;
  children?: React.ReactNode;
}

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
          className={cn(
            "fixed inset-0 z-50 bg-bg/70 backdrop-blur-[6px] tl-backdrop",
            backdropClassName,
          )}
        />
        <div
          data-slot="modal-frame"
          className={cn("fixed inset-0 z-50 flex", frameClassName)}
          onPointerDown={(event) => {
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
