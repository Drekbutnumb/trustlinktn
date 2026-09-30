import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * EmptyState — "nothing here (yet)" for lists and results, in the language of the
 * drawing's empty scan result: a `--panel2` box with a 1px line border and 12px
 * radius, an optional chip, a bold 14.5px title and a muted 13.5px text, then the
 * actions ("Ajoutez votre reçu", "Déposez une réclamation").
 *
 *   <EmptyState
 *     icon={<Inbox />}
 *     chip={<Chip variant="faint" size="md">{t("noReports")}</Chip>}
 *     title={t("empty.title")}
 *     text={t("empty.text")}
 *     action={<Button variant="secondary">{t("empty.action")}</Button>}
 *   />
 *
 * Wording is the caller's job: facts ("Aucun signalement pour l'instant"), never a
 * label, never "clean" or "safe".
 */
export const emptyStateVariants = cva("flex flex-col text-text", {
  variants: {
    align: {
      start: "items-start text-start",
      center: "items-center text-center",
    },
    bordered: {
      true: "rounded-tile border border-line bg-panel2",
      false: "",
    },
    size: {
      sm: "gap-1.5 px-4 py-4",
      md: "gap-2 px-5 py-6",
      lg: "gap-3 px-6 py-10",
    },
  },
  defaultVariants: { align: "center", bordered: true, size: "md" },
});

export interface EmptyStateProps
  extends Omit<React.ComponentProps<"div">, "title">, VariantProps<typeof emptyStateVariants> {
  /** A 20px stroke icon (Lucide); shown in a 44px panel box. */
  icon?: React.ReactNode;
  /** A `Chip` above the title (the drawing: "Aucun signalement pour l'instant"). */
  chip?: React.ReactNode;
  title: React.ReactNode;
  text?: React.ReactNode;
  /** One or more buttons / links; rendered in a wrapping row. */
  action?: React.ReactNode;
  /** Heading level of the title (default `h3`, `p` for inline empties). */
  as?: "h2" | "h3" | "h4" | "p";
}

export function EmptyState({
  icon,
  chip,
  title,
  text,
  action,
  as: Title = "h3",
  align,
  bordered,
  size,
  className,
  children,
  ...props
}: EmptyStateProps) {
  return (
    <div
      data-slot="empty-state"
      className={cn(emptyStateVariants({ align, bordered, size }), className)}
      {...props}
    >
      {icon ? (
        <span
          aria-hidden="true"
          data-slot="empty-state-icon"
          className="mb-1.5 flex size-11 shrink-0 items-center justify-center rounded-tile border border-line-hi bg-panel text-text [&_svg]:size-5"
        >
          {icon}
        </span>
      ) : null}
      {chip ? <span data-slot="empty-state-chip">{chip}</span> : null}
      <Title data-slot="empty-state-title" className="m-0 text-[14.5px] leading-[1.45] font-bold">
        {title}
      </Title>
      {text ? (
        <p
          data-slot="empty-state-text"
          className="m-0 max-w-[46ch] text-[13.5px] leading-[1.45] text-muted"
        >
          {text}
        </p>
      ) : null}
      {children}
      {action ? (
        <div
          data-slot="empty-state-action"
          className={cn(
            "mt-2 flex flex-wrap gap-2",
            align === "start" ? "justify-start" : "justify-center",
          )}
        >
          {action}
        </div>
      ) : null}
    </div>
  );
}
