"use client";

import { X } from "lucide-react";
import type { Variants } from "motion/react";
import * as React from "react";

import { cn, focusRing } from "@/lib/utils";

import {
  ModalClose,
  ModalLayer,
  ModalRoot,
  ModalTrigger,
  useDirection,
  useIsPhone,
  useModalContext,
  type ModalCloseProps,
  type ModalLayerProps,
  type ModalRootProps,
  type ModalTriggerProps,
} from "./overlay";

/**
 * Sheet — a panel sliding in from an edge: the phone menu, filters, a claim
 * thread's detail, the assistant panel. Same glass panel as the Dialog, anchored
 * to a side. `side="auto"` (default) is the end side on desktop and the bottom on
 * a phone (a bottom sheet with a drag handle, rounded top, 85dvh max).
 *
 *   <Sheet>
 *     <SheetTrigger asChild><Button variant="ghost" size="icon" aria-label={t("menu")}>…</Button></SheetTrigger>
 *     <SheetContent closeLabel={t("common.actions.close")} side="auto">
 *       <SheetHeader><SheetTitle>…</SheetTitle></SheetHeader>
 *       <SheetBody>…</SheetBody>
 *     </SheetContent>
 *   </Sheet>
 *
 * `start` / `end` are logical (they flip in Arabic); the slide direction follows.
 */
export type SheetProps = ModalRootProps;
export const Sheet = ModalRoot;
export type SheetTriggerProps = ModalTriggerProps;
export const SheetTrigger = ModalTrigger;
export type SheetCloseProps = ModalCloseProps;
export const SheetClose = ModalClose;

export type SheetSide = "start" | "end" | "bottom" | "auto";
type ResolvedSide = Exclude<SheetSide, "auto">;

const panelBase = [
  "flex flex-col overflow-hidden border-line-hi bg-panel text-text",
  "shadow-lg backdrop-blur-[14px]",
];

const sideClasses: Record<ResolvedSide, string> = {
  start: "inset-y-0 start-0 h-full w-[min(420px,calc(100%-40px))] rounded-e-xl border-e",
  end: "inset-y-0 end-0 h-full w-[min(420px,calc(100%-40px))] rounded-s-xl border-s",
  bottom: "inset-x-0 bottom-0 max-h-[85dvh] w-full rounded-t-xl border-t pt-2",
};

function motionFor(side: ResolvedSide, rtl: boolean): Variants {
  if (side === "bottom") {
    return { hidden: { y: "100%", opacity: 1 }, visible: { y: 0, opacity: 1 } };
  }
  // `start` is the left edge in LTR and the right edge in RTL.
  const fromLeft = side === "start" ? !rtl : rtl;
  return {
    hidden: { x: fromLeft ? "-100%" : "100%", opacity: 1 },
    visible: { x: 0, opacity: 1 },
  };
}

export interface SheetContentProps extends Omit<ModalLayerProps, "variants" | "frameClassName"> {
  side?: SheetSide;
  /** Accessible name of the X button (`t("common.actions.close")`). Required unless `hideClose`. */
  closeLabel?: string;
  hideClose?: boolean;
  /** Drag-handle bar on the bottom sheet (default true). Decorative: the X button and Escape close. */
  handle?: boolean;
}

export function SheetContent({
  side = "auto",
  closeLabel,
  hideClose = false,
  handle = true,
  className,
  children,
  ...props
}: SheetContentProps) {
  const phone = useIsPhone();
  const rtl = useDirection() === "rtl";
  const resolved: ResolvedSide = side === "auto" ? (phone ? "bottom" : "end") : side;
  const variants = React.useMemo(() => motionFor(resolved, rtl), [resolved, rtl]);

  return (
    <ModalLayer
      variants={variants}
      className={cn("absolute", panelBase, sideClasses[resolved], className)}
      data-side={resolved}
      {...props}
    >
      {resolved === "bottom" && handle ? (
        <span
          aria-hidden="true"
          data-slot="sheet-handle"
          className="mx-auto mt-1 mb-1 block h-1 w-10 shrink-0 rounded-full bg-line-hi"
        />
      ) : null}
      {!hideClose ? (
        <SheetClose
          aria-label={closeLabel}
          title={closeLabel}
          data-slot="sheet-close"
          className={cn(
            "absolute end-3 top-3 z-10 inline-flex size-9 cursor-pointer items-center justify-center rounded-sm text-muted",
            "transition-colors duration-200 hover:bg-panel2 hover:text-text motion-reduce:transition-none",
            resolved === "bottom" && "top-4",
            focusRing,
          )}
        >
          <X size={18} strokeWidth={2.2} aria-hidden="true" />
        </SheetClose>
      ) : null}
      {children}
    </ModalLayer>
  );
}

export function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-header"
      className={cn("flex flex-col gap-1.5 px-6 pe-14 pt-5 pb-3", className)}
      {...props}
    />
  );
}

export function SheetTitle({ className, id, ...props }: React.ComponentProps<"h2">) {
  const { ids } = useModalContext("SheetTitle");
  return (
    <h2
      id={id ?? ids.title}
      data-slot="sheet-title"
      className={cn(
        "m-0 font-display text-[19px] leading-[1.25] font-bold tracking-[-0.01em] text-text",
        className,
      )}
      {...props}
    />
  );
}

export function SheetDescription({ className, id, ...props }: React.ComponentProps<"p">) {
  const { ids } = useModalContext("SheetDescription");
  return (
    <p
      id={id ?? ids.description}
      data-slot="sheet-description"
      className={cn("m-0 text-[13.5px] leading-[1.5] text-muted", className)}
      {...props}
    />
  );
}

/** The scrollable part of the sheet. */
export function SheetBody({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-body"
      className={cn(
        "min-h-0 flex-1 overflow-y-auto px-6 py-3 text-[14px] leading-[1.5]",
        className,
      )}
      {...props}
    />
  );
}

export function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn(
        "flex flex-col gap-2 border-t border-line2 px-6 pt-3 pb-[max(20px,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end",
        className,
      )}
      {...props}
    />
  );
}
