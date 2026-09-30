import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

export type MonoProps = ComponentProps<"span">;

/**
 * Mono — data in JetBrains Mono that always reads left to right: a handle, a phone number,
 * a permalink, a scan id, a date like `12/09`.
 *
 * `dir="ltr"` isolates the run (`unicode-bidi: isolate`): in an Arabic paragraph the bidi
 * algorithm treats the spaces and punctuation between digits as right-to-left and would draw
 * `+216 22 123 456` as `456 123 22 +216`, `@handle` as `handle@` and `host/ar?q=…` out of
 * order.
 *
 * `text-align: match-parent` keeps the box aligned like its surroundings (the parent's
 * `start`: right in RTL, left in LTR) when a column flex or a block stretches it, so the
 * mirrored layout is untouched; as an inline piece it is an inline-block placed by the
 * parent's own writing direction. Chromium only knows the prefixed keyword
 * (`CSS.supports("text-align", "match-parent")` is false there and the rule is dropped), so
 * the prefixed value is the base and the standard one is added where it is supported
 * (Firefox, Safari). Two plain `[text-align:…]` classes would not survive `cn()`:
 * tailwind-merge keeps only the last arbitrary value of a property.
 */
export function Mono({ className, ...props }: MonoProps) {
  return (
    <span
      dir="ltr"
      data-slot="mono"
      className={cn(
        "inline-block font-mono",
        "[text-align:-webkit-match-parent] supports-[text-align:match-parent]:[text-align:match-parent]",
        className,
      )}
      {...props}
    />
  );
}
