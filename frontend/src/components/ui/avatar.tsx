import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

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
