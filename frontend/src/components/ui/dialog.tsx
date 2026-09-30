"use client";

import { cva, type VariantProps } from "class-variance-authority";
import { X } from "lucide-react";
import type { Variants } from "motion/react";
import * as React from "react";

import { cn, focusRing } from "@/lib/utils";

import {
  ModalClose,
  ModalLayer,
  ModalRoot,
  ModalTrigger,
  useModalContext,
  type ModalCloseProps,
  type ModalLayerProps,
  type ModalRootProps,
  type ModalTriggerProps,
} from "./overlay";

/**
 * Dialog — a centred modal in the drawing's console language: glass panel
 * (`--panel`, 1px `--line-hi` border, 18px radius, `--shadow-lg`, 14px blur),
 * a hairline highlight on top, Space Grotesk title, muted description, footer
 * with the actions. On a phone it becomes a full-width card with 16px gutters.
 *
 *   <Dialog>
 *     <DialogTrigger asChild><Button>Déposer</Button></DialogTrigger>
 *     <DialogContent closeLabel={t("common.actions.close")}>
 *       <DialogHeader>
 *         <DialogTitle>…</DialogTitle>
 *         <DialogDescription>…</DialogDescription>
 *       </DialogHeader>
 *       …
 *       <DialogFooter>
 *         <DialogClose asChild><Button variant="outline">{t("cancel")}</Button></DialogClose>
 *         <Button>{t("confirm")}</Button>
 *       </DialogFooter>
 *     </DialogContent>
 *   </Dialog>
 *
 * Every label comes from the messages through props (`closeLabel`); nothing is
 * hard-coded. Always render a `DialogTitle` (or pass `aria-label` to the content).
 */
export type DialogProps = ModalRootProps;
export const Dialog = ModalRoot;
export type DialogTriggerProps = ModalTriggerProps;
export const DialogTrigger = ModalTrigger;
export type DialogCloseProps = ModalCloseProps;
export const DialogClose = ModalClose;

export const dialogVariants = cva(
  [
    "flex max-h-[calc(100dvh-32px)] w-full flex-col overflow-hidden rounded-xl border border-line-hi bg-panel text-text",
    "shadow-lg backdrop-blur-[14px]",
    "before:pointer-events-none before:absolute before:inset-x-[14px] before:top-0 before:h-px before:rounded-[1px]",
    "before:bg-[linear-gradient(90deg,transparent,var(--hi),transparent)]",
  ],
  {
    variants: {
      size: {
        sm: "sm:max-w-[420px]",
        md: "sm:max-w-[520px]",
        lg: "sm:max-w-[720px]",
      },
    },
    defaultVariants: { size: "md" },
  },
);

const dialogMotion: Variants = {
  hidden: { opacity: 0, scale: 0.96, y: 8 },
  visible: { opacity: 1, scale: 1, y: 0 },
};

export interface DialogContentProps
  extends
    Omit<ModalLayerProps, "variants" | "frameClassName">,
    VariantProps<typeof dialogVariants> {
  /** Accessible name of the X button (e.g. `t("common.actions.close")`). Required unless `hideClose`. */
  closeLabel?: string;
  /** No X button (use with `dismissible={false}` for a decision the user must take). */
  hideClose?: boolean;
}

export function DialogContent({
  size,
  closeLabel,
  hideClose = false,
  className,
  children,
  ...props
}: DialogContentProps) {
  return (
    <ModalLayer
      variants={dialogMotion}
      frameClassName="items-center justify-center p-4"
      className={cn(dialogVariants({ size }), className)}
      {...props}
    >
      {!hideClose ? (
        <DialogClose
          aria-label={closeLabel}
          title={closeLabel}
          data-slot="dialog-close"
          className={cn(
            "absolute end-3 top-3 z-10 inline-flex size-9 cursor-pointer items-center justify-center rounded-sm text-muted",
            "transition-colors duration-200 hover:bg-panel2 hover:text-text motion-reduce:transition-none",
            focusRing,
          )}
        >
          <X size={18} strokeWidth={2.2} aria-hidden="true" />
        </DialogClose>
      ) : null}
      {children}
    </ModalLayer>
  );
}

export function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-1.5 px-6 pe-14 pt-6 pb-2", className)}
      {...props}
    />
  );
}

export function DialogTitle({ className, id, ...props }: React.ComponentProps<"h2">) {
  const { ids } = useModalContext("DialogTitle");
  return (
    <h2
      id={id ?? ids.title}
      data-slot="dialog-title"
      className={cn(
        "m-0 font-display text-[20px] leading-[1.25] font-bold tracking-[-0.01em] text-text",
        className,
      )}
      {...props}
    />
  );
}

export function DialogDescription({ className, id, ...props }: React.ComponentProps<"p">) {
  const { ids } = useModalContext("DialogDescription");
  return (
    <p
      id={id ?? ids.description}
      data-slot="dialog-description"
      className={cn("m-0 text-[13.5px] leading-[1.5] text-muted", className)}
      {...props}
    />
  );
}

/** Scrollable middle part (the header and footer stay put). */
export function DialogBody({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-body"
      className={cn(
        "min-h-0 flex-1 overflow-y-auto px-6 py-4 text-[14px] leading-[1.5]",
        className,
      )}
      {...props}
    />
  );
}

export function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "flex flex-col-reverse gap-2 px-6 pt-2 pb-6 sm:flex-row sm:justify-end [&>*]:sm:min-w-[120px]",
        className,
      )}
      {...props}
    />
  );
}
