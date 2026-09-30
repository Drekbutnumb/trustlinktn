import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

/**
 * Avatar — the drawing's square avatar: one or two initials in Space Grotesk bold (or an
 * icon) in a `--line-hi` box.
 * tone  dark  = the dark gradient of the report header (`--avatar-bg`, same in both themes)
 *       plain = `--panel2` box, text colour (a page with nothing on record)
 * size  sm 30px (header account button) · md 36px (menu sheet) · lg 42px / 17px / r12 (the
 *       drawing's store avatar in the scan report)
 */
export const avatarVariants = cva(
  "flex shrink-0 items-center justify-center border border-line-hi font-display font-bold",
  {
    variants: {
      tone: {
        dark: "bg-avatar text-avatar-text",
        plain: "bg-panel2 text-text",
      },
      size: {
        sm: "size-[30px] rounded-sm text-[13px]",
        md: "size-[36px] rounded-sm text-[15px]",
        lg: "size-[42px] rounded-tile text-[17px]",
      },
    },
    defaultVariants: { tone: "dark", size: "lg" },
  },
);

export interface AvatarProps extends ComponentProps<"span">, VariantProps<typeof avatarVariants> {}

/**
 * Decorative by default (`aria-hidden`): the name or the handle is always printed next to
 * it. The caller passes the initials (or an icon) as children.
 */
export function Avatar({ className, tone, size, ...props }: AvatarProps) {
  return (
    <span
      aria-hidden="true"
      data-slot="avatar"
      className={cn(avatarVariants({ tone, size }), className)}
      {...props}
    />
  );
}
