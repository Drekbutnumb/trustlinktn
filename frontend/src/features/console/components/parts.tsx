"use client";

/**
 * Small pieces shared by the console states: platform tag, the mono handle
 * line with its copy button, micro-bars, the level chip, action rows.
 * Sizes and colours are the drawing's (tokens only). The avatar and the mono
 * data span (`Avatar`, `Mono`) are shared primitives of `@/components/ui`.
 */
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";

import { Chip, Icon, Mono, VisuallyHidden } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import type { Tier } from "@/lib/api";
import { cn, focusRing } from "@/lib/utils";

import styles from "../console.module.css";
import { tierDef } from "../data";

/* ------------------------------------------------------------------ */
/* Platform tag under the handle ("Instagram")                         */
/* ------------------------------------------------------------------ */

export function PlatformTag({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-tag border border-line-hi bg-panel2 px-[7px] py-0.5 font-semibold text-text">
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Mono handle + copy button                                           */
/* ------------------------------------------------------------------ */

export function CopyButton({ text, className }: { text: string; className?: string }) {
  const t = useTranslations("console");
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard?.writeText(text);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked (insecure context, permissions): nothing to do.
    }
  };

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={t("report.copy")}
      title={t("report.copy")}
      data-copied={copied ? "" : undefined}
      className={cn(
        "flex size-6 shrink-0 items-center justify-center rounded-tag text-muted transition-colors hover:text-text",
        // 24px as drawn; an invisible hit zone makes it a 44px touch target on phones (< md).
        "relative max-md:before:absolute max-md:before:-inset-2.5",
        "data-[copied]:text-green",
        focusRing,
        className,
      )}
    >
      <Icon name={copied ? "check" : "copy"} size={14} strokeWidth={2.2} />
      <VisuallyHidden aria-live="polite">{copied ? t("report.copied") : ""}</VisuallyHidden>
    </button>
  );
}

/**
 * The identifier line: the display string for reading (`tiktok: @bestdeals.tn.demo`,
 * `LookupOut.display`) and, with `copyText`, the copy button.
 *
 * `copyText` is what lands on the clipboard and must be a value the paste box accepts:
 * the link that was scanned (`tiktok.com/@bestdeals.tn.demo`). The display string is not
 * one: `POST /lookup/store {"url": "tiktok: @bestdeals.tn.demo"}` answers
 * `422 invalid_identifier`, so pasting it back would end on "Entrée non reconnue".
 */
export function HandleLine({
  handle,
  copyText,
  size = "lg",
  className,
}: {
  /** Shown in mono; for reading only. */
  handle: string;
  /** A scannable value (the scanned link). No button without it. */
  copyText?: string;
  size?: "lg" | "md";
  className?: string;
}) {
  return (
    <span className={cn("flex min-w-0 items-center gap-2", className)}>
      {/* Plain text on purpose: aria-label is prohibited on a generic span and would replace the handle. */}
      <Mono
        data-slot="handle"
        className={cn(
          "min-w-0 overflow-hidden font-semibold text-ellipsis whitespace-nowrap",
          size === "lg" ? "text-[17px]" : "text-[15px]",
        )}
      >
        {handle}
      </Mono>
      {copyText ? <CopyButton text={copyText} /> : null}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Micro-bar (3px) filling to a ratio                                  */
/* ------------------------------------------------------------------ */

export function MicroBar({ ratio, className }: { ratio: number; className?: string }) {
  const pct = `${Math.round(Math.max(0, Math.min(1, ratio)) * 100)}%`;
  return (
    <span className={styles.bar} aria-hidden="true">
      <span
        className={cn(styles.barFill, className)}
        style={{ "--tl-fill": pct } as React.CSSProperties}
        data-fill={pct}
      />
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Level chip: tier colour + icon (drawing: "Signalements corroborés") */
/* ------------------------------------------------------------------ */

export function LevelChip({
  tier,
  children,
  pop = true,
  className,
}: {
  tier: Tier;
  children: ReactNode;
  pop?: boolean;
  className?: string;
}) {
  const def = tierDef(tier);
  return (
    <Chip
      variant="neutral"
      size="md"
      data-tier={tier}
      className={cn("gap-[7px] border-transparent", def.chipClassName, pop && "tl-pop", className)}
    >
      <Icon name={def.icon} size={13} strokeWidth={2.6} />
      {children}
    </Chip>
  );
}

/* ------------------------------------------------------------------ */
/* Action row: "Vous avez commandé ici ? Ajoutez votre reçu →"          */
/* ------------------------------------------------------------------ */

export function ActionRow({
  href,
  children,
  className,
  ...rest
}: Omit<ComponentProps<typeof Link>, "href"> & { href: string }) {
  return (
    <Link
      href={href}
      className={cn(
        "tl-card flex h-[46px] items-center justify-between rounded-md border border-transparent bg-panel2 px-4 text-sm font-bold",
        focusRing,
        className,
      )}
      {...rest}
    >
      <span>{children}</span>
      <span className="tl-arrow" aria-hidden="true">
        →
      </span>
    </Link>
  );
}

/* ------------------------------------------------------------------ */
/* Titles with the red lock (gates)                                    */
/* ------------------------------------------------------------------ */

export function LockTitle({ children }: { children: ReactNode }) {
  return (
    <span className="flex items-center gap-2.5 font-display text-[19px] font-bold">
      <Icon name="lock" size={20} strokeWidth={2.4} className="shrink-0 text-red-text" />
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Boxed panel (r12, input fill, line2 border)                          */
/* ------------------------------------------------------------------ */

export function Panel({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("box-border rounded-tile border border-line2 bg-input", className)}
      {...props}
    />
  );
}
