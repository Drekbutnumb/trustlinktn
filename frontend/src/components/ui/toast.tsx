"use client";

import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from "lucide-react";
import { AnimatePresence, motion, type Transition } from "motion/react";
import * as React from "react";

import { DUR_WIN, DUR_WIN_OUT, EASE_EMPH, EASE_EXIT } from "@/components/motion/easing";
import { usePrefersReducedMotion } from "@/components/motion/usePrefersReducedMotion";
import { cn, focusRing } from "@/lib/utils";

import { Spinner } from "./spinner";

/**
 * Toast — short, stacked notifications ("Copié", "Réclamation envoyée", an API
 * error). A module-level store (no provider needed) drives one `<Toaster>` mounted
 * in the layout; `useToast()` / `toast()` push from anywhere (components, hooks,
 * the API layer). Auto-dismiss (5 s, 8 s for errors, `duration: 0` = sticky),
 * paused while the pointer is over the stack, closable, optional action button.
 *
 * Accessibility: the list is a polite live region that exists before any toast
 * (so additions are announced); error toasts are `role="alert"`, the rest
 * `role="status"`. Text comes from the caller (messages); the X button's label
 * comes from `<Toaster closeLabel>`.
 *
 * Look: glass panel (`--panel`, `--line-hi` border, 12px radius, `--shadow-md`),
 * variant icon (green tick, red-text alert, warn triangle, muted info), 13.5px text.
 * Motion: the windows' timing (`--dur-win` / `--ease-emph` in, `--dur-win-out` / `--ease-exit`
 * out): a toast slides in from its edge and fades, slides back out; the others glide to their new
 * place. Nothing moves under reduced motion.
 */
export type ToastVariant = "neutral" | "success" | "error" | "warn" | "info" | "loading";

export interface ToastAction {
  label: React.ReactNode;
  onClick: () => void;
}

export interface ToastOptions {
  /** Provide your own id to update / dismiss the same toast later. */
  id?: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  variant?: ToastVariant;
  /** Milliseconds before auto-dismiss; `0` (or `Infinity`) keeps it until closed. */
  duration?: number;
  action?: ToastAction;
  onDismiss?: () => void;
}

export interface ToastItem extends ToastOptions {
  id: string;
  variant: ToastVariant;
  duration: number;
  createdAt: number;
}

export const TOAST_DURATION = 5000;
export const TOAST_ERROR_DURATION = 8000;

/* ------------------------------------------------------------------ */
/* Store                                                               */
/* ------------------------------------------------------------------ */

interface TimerEntry {
  handle: ReturnType<typeof setTimeout> | null;
  remaining: number;
  startedAt: number;
}

export interface ToastStore {
  getSnapshot(): readonly ToastItem[];
  getServerSnapshot(): readonly ToastItem[];
  subscribe(listener: () => void): () => void;
  add(options: ToastOptions): string;
  update(id: string, patch: Partial<ToastOptions>): void;
  dismiss(id: string): void;
  clear(): void;
  /** Stop the auto-dismiss timers (pointer over the stack). */
  pause(): void;
  resume(): void;
}

const EMPTY: readonly ToastItem[] = Object.freeze([]);

let counter = 0;
function nextId(): string {
  counter += 1;
  return `toast-${counter}`;
}

function defaultDuration(variant: ToastVariant): number {
  if (variant === "loading") return 0;
  if (variant === "error") return TOAST_ERROR_DURATION;
  return TOAST_DURATION;
}

export function createToastStore(): ToastStore {
  let items: readonly ToastItem[] = EMPTY;
  const listeners = new Set<() => void>();
  const timers = new Map<string, TimerEntry>();
  let paused = false;

  function emit() {
    for (const l of listeners) l();
  }

  function set(next: readonly ToastItem[]) {
    items = Object.freeze(next);
    emit();
  }

  function clearTimer(id: string) {
    const entry = timers.get(id);
    if (entry?.handle) clearTimeout(entry.handle);
    timers.delete(id);
  }

  function startTimer(id: string, ms: number) {
    clearTimer(id);
    if (!(ms > 0) || !Number.isFinite(ms)) return;
    const entry: TimerEntry = { handle: null, remaining: ms, startedAt: Date.now() };
    timers.set(id, entry);
    if (!paused) entry.handle = setTimeout(() => dismiss(id), ms);
  }

  function dismiss(id: string) {
    const item = items.find((t) => t.id === id);
    clearTimer(id);
    if (!item) return;
    set(items.filter((t) => t.id !== id));
    item.onDismiss?.();
  }

  return {
    getSnapshot: () => items,
    getServerSnapshot: () => EMPTY,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    add(options) {
      const id = options.id ?? nextId();
      const variant = options.variant ?? "neutral";
      const duration = options.duration ?? defaultDuration(variant);
      const item: ToastItem = { ...options, id, variant, duration, createdAt: Date.now() };
      const without = items.filter((t) => t.id !== id);
      set([...without, item]);
      startTimer(id, duration);
      return id;
    },
    update(id, patch) {
      const current = items.find((t) => t.id === id);
      if (!current) return;
      const variant = patch.variant ?? current.variant;
      const duration =
        patch.duration ??
        (patch.variant !== undefined ? defaultDuration(variant) : current.duration);
      const next: ToastItem = { ...current, ...patch, id, variant, duration };
      set(items.map((t) => (t.id === id ? next : t)));
      startTimer(id, duration);
    },
    dismiss,
    clear() {
      for (const id of Array.from(timers.keys())) clearTimer(id);
      const gone = items;
      set(EMPTY);
      for (const item of gone) item.onDismiss?.();
    },
    pause() {
      if (paused) return;
      paused = true;
      const now = Date.now();
      for (const entry of timers.values()) {
        if (!entry.handle) continue;
        clearTimeout(entry.handle);
        entry.handle = null;
        entry.remaining = Math.max(0, entry.remaining - (now - entry.startedAt));
      }
    },
    resume() {
      if (!paused) return;
      paused = false;
      for (const [id, entry] of timers) {
        if (entry.handle) continue;
        entry.startedAt = Date.now();
        entry.handle = setTimeout(() => dismiss(id), entry.remaining);
      }
    },
  };
}

/** The app-wide store used by `toast()` and the default `<Toaster>`. */
export const toastStore: ToastStore = createToastStore();

export interface ToastPromiseMessages<T> {
  loading: Pick<ToastOptions, "title" | "description">;
  success:
    | Pick<ToastOptions, "title" | "description">
    | ((value: T) => Pick<ToastOptions, "title" | "description">);
  error:
    | Pick<ToastOptions, "title" | "description">
    | ((error: unknown) => Pick<ToastOptions, "title" | "description">);
}

function makeToast(store: ToastStore) {
  const fn = (options: ToastOptions) => store.add(options);
  const variant =
    (v: ToastVariant) =>
    (title: React.ReactNode, options: Omit<ToastOptions, "title" | "variant"> = {}) =>
      store.add({ ...options, title, variant: v });
  return Object.assign(fn, {
    success: variant("success"),
    error: variant("error"),
    warn: variant("warn"),
    info: variant("info"),
    loading: variant("loading"),
    dismiss: (id?: string) => (id === undefined ? store.clear() : store.dismiss(id)),
    update: (id: string, patch: Partial<ToastOptions>) => store.update(id, patch),
    /** One toast that follows a promise: loading -> success | error. */
    promise<T>(promise: Promise<T>, messages: ToastPromiseMessages<T>, id?: string): Promise<T> {
      const toastId = store.add({ ...messages.loading, id, variant: "loading" });
      promise.then(
        (value) => {
          const m =
            typeof messages.success === "function" ? messages.success(value) : messages.success;
          store.update(toastId, { ...m, variant: "success" });
        },
        (error: unknown) => {
          const m = typeof messages.error === "function" ? messages.error(error) : messages.error;
          store.update(toastId, { ...m, variant: "error" });
        },
      );
      return promise;
    },
  });
}

export type ToastFn = ReturnType<typeof makeToast>;

/** Push from anywhere: `toast({ title })`, `toast.success(title)`, `toast.error(title, { description })`. */
export const toast: ToastFn = makeToast(toastStore);

/* ------------------------------------------------------------------ */
/* Hook                                                                */
/* ------------------------------------------------------------------ */

const ToastStoreContext = React.createContext<ToastStore>(toastStore);

/** Tests / stories: render a `<Toaster>` and callers against a private store. */
export function ToastStoreProvider({
  store,
  children,
}: {
  store: ToastStore;
  children: React.ReactNode;
}) {
  return <ToastStoreContext.Provider value={store}>{children}</ToastStoreContext.Provider>;
}

export interface UseToastResult {
  readonly toasts: readonly ToastItem[];
  readonly toast: ToastFn;
  dismiss(id?: string): void;
}

export function useToast(): UseToastResult {
  const store = React.useContext(ToastStoreContext);
  const toasts = React.useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot,
  );
  const fn = React.useMemo(() => (store === toastStore ? toast : makeToast(store)), [store]);
  return React.useMemo(
    () => ({
      toasts,
      toast: fn,
      dismiss: (id?: string) => (id === undefined ? store.clear() : store.dismiss(id)),
    }),
    [toasts, fn, store],
  );
}

/* ------------------------------------------------------------------ */
/* Viewport                                                            */
/* ------------------------------------------------------------------ */

export const toastClassName = cn(
  "pointer-events-auto relative flex w-full items-start gap-3 overflow-hidden rounded-tile border border-line-hi bg-panel p-3.5 pe-2 text-[13.5px] leading-[1.45] text-text",
  "shadow-md backdrop-blur-[14px]",
);

const iconClass: Record<ToastVariant, string> = {
  neutral: "text-muted",
  success: "text-green",
  error: "text-red-text",
  warn: "text-warn-text",
  info: "text-muted",
  loading: "text-red-text",
};

function ToastIcon({ variant }: { variant: ToastVariant }) {
  const common = { size: 18, strokeWidth: 2.2, "aria-hidden": true as const };
  const icon =
    variant === "success" ? (
      <CircleCheck {...common} />
    ) : variant === "error" ? (
      <CircleAlert {...common} />
    ) : variant === "warn" ? (
      <TriangleAlert {...common} />
    ) : variant === "info" ? (
      <Info {...common} />
    ) : variant === "loading" ? (
      <Spinner size={16} />
    ) : null;
  if (!icon) return null;
  return (
    <span data-slot="toast-icon" className={cn("mt-px flex shrink-0", iconClass[variant])}>
      {icon}
    </span>
  );
}

export type ToastPosition = "bottom-end" | "bottom-center" | "top-end" | "top-center";

const positionClasses: Record<ToastPosition, string> = {
  "bottom-end": "bottom-4 end-4 items-end",
  "bottom-center": "bottom-4 left-1/2 -translate-x-1/2 items-center",
  "top-end": "top-4 end-4 items-end",
  "top-center": "top-4 left-1/2 -translate-x-1/2 items-center",
};

const RISE: Transition = { duration: DUR_WIN, ease: EASE_EMPH };
const FALL: Transition = { duration: DUR_WIN_OUT, ease: EASE_EXIT };
/** How far a toast slides from its edge (px). */
const SLIDE = 12;
const INSTANT: Transition = { duration: 0 };

export interface ToasterProps extends Omit<React.ComponentProps<"section">, "children"> {
  /** Accessible name of every X button (`t("common.actions.close")`). */
  closeLabel: string;
  /** Accessible name of the region (e.g. `t("header.notifications")`). */
  label?: string;
  position?: ToastPosition;
  /** How many toasts are visible at once; older ones are dropped (default 4). */
  max?: number;
}

/** Mount once in the layout (inside the providers). */
export function Toaster({
  closeLabel,
  label,
  position = "bottom-end",
  max = 4,
  className,
  ...props
}: ToasterProps) {
  const { toasts, dismiss } = useToast();
  const store = React.useContext(ToastStoreContext);
  const reduced = usePrefersReducedMotion();
  const visible = toasts.slice(-max);
  const top = position.startsWith("top");

  return (
    <section
      aria-label={label}
      data-slot="toaster"
      className={cn(
        "pointer-events-none fixed z-[70] flex w-[calc(100%-32px)] flex-col gap-2 sm:w-[380px]",
        positionClasses[position],
        className,
      )}
      onPointerEnter={() => store.pause()}
      onPointerLeave={() => store.resume()}
      onFocus={() => store.pause()}
      onBlur={() => store.resume()}
      {...props}
    >
      <ol
        aria-live="polite"
        aria-relevant="additions text"
        className="m-0 flex list-none flex-col gap-2 p-0"
      >
        <AnimatePresence initial={false}>
          {visible.map((item) => (
            <motion.li
              key={item.id}
              layout={!reduced}
              initial={{ opacity: 0, y: top ? -SLIDE : SLIDE }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: top ? -SLIDE / 2 : SLIDE / 2, transition: reduced ? INSTANT : FALL }}
              transition={reduced ? INSTANT : RISE}
              role={item.variant === "error" ? "alert" : "status"}
              data-slot="toast"
              data-variant={item.variant}
              className={toastClassName}
            >
              <ToastIcon variant={item.variant} />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5 py-px">
                <div data-slot="toast-title" className="font-bold">
                  {item.title}
                </div>
                {item.description ? (
                  <div data-slot="toast-description" className="text-[13px] text-muted">
                    {item.description}
                  </div>
                ) : null}
                {item.action ? (
                  <button
                    type="button"
                    data-slot="toast-action"
                    onClick={() => {
                      item.action?.onClick();
                      dismiss(item.id);
                    }}
                    className={cn(
                      "mt-1.5 inline-flex h-8 w-fit cursor-pointer items-center rounded-sm border border-line-hi bg-panel2 px-3 text-[12.5px] font-bold text-text hover:border-faint",
                      focusRing,
                    )}
                  >
                    {item.action.label}
                  </button>
                ) : null}
              </div>
              <button
                type="button"
                aria-label={closeLabel}
                title={closeLabel}
                data-slot="toast-close"
                onClick={() => dismiss(item.id)}
                className={cn(
                  "-mt-1 inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted hover:bg-panel2 hover:text-text",
                  focusRing,
                )}
              >
                <X size={16} strokeWidth={2.2} aria-hidden="true" />
              </button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ol>
    </section>
  );
}
