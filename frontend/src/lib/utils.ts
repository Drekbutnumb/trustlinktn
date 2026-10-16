import { clsx, type ClassValue } from "clsx";
import type { Ref, RefCallback } from "react";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge only knows Tailwind's default scale names. The token utilities of
 * src/app/globals.css that are not among them are declared here, so a later class still
 * replaces an earlier one (`cn("rounded-tile", "rounded-md")` = `rounded-md`). Without this a
 * primitive's default radius / shadow / duration would stay next to the caller's override and
 * the winner would depend on the order of the CSS file. Add a name here when globals.css
 * gains a radius, shadow, easing or duration utility.
 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      // xs sm md lg xl are default names already
      radius: ["bar", "tag", "pill", "tile", "strip"],
      // md lg are default names already
      shadow: ["hover", "focus", "cta-hover", "chip", "dot", "help", "help-hover", "green-dot"],
      // out is a default name already
      ease: ["pop", "emph", "exit"],
    },
    classGroups: {
      duration: [{ duration: ["fast", "normal", "slow"] }],
    },
  },
});

/** Merge Tailwind class lists: `clsx` for conditionals, `twMerge` for conflicts. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/**
 * Keyboard focus ring shared by every interactive primitive.
 * Drawing: 2px flag-red outline. Mouse focus keeps the browser default (none).
 */
export const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red";

/** Same ring, flush with the element (inputs, tabs) plus the soft red halo of the drawing. */
export const focusRingInset =
  "focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-red focus-visible:[box-shadow:0_0_0_6px_color-mix(in_srgb,var(--red)_16%,transparent)]";

/** Combine several React refs (callback or object) into one callback ref. */
export function composeRefs<T>(...refs: Array<Ref<T> | undefined | null>): RefCallback<T> {
  return (node) => {
    for (const ref of refs) {
      if (!ref) continue;
      if (typeof ref === "function") ref(node);
      else (ref as { current: T | null }).current = node;
    }
  };
}
