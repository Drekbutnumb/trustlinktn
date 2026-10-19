import { clsx, type ClassValue } from "clsx";
import type { Ref, RefCallback } from "react";
import { extendTailwindMerge } from "tailwind-merge";

const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      radius: ["bar", "tag", "pill", "tile", "strip"],
      shadow: ["hover", "focus", "cta-hover", "chip", "dot", "help", "help-hover", "green-dot"],
      ease: ["pop", "emph", "exit"],
    },
    classGroups: {
      duration: [{ duration: ["fast", "normal", "slow"] }],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red";

export const focusRingInset =
  "focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-red focus-visible:[box-shadow:0_0_0_6px_color-mix(in_srgb,var(--red)_16%,transparent)]";

export function composeRefs<T>(...refs: Array<Ref<T> | undefined | null>): RefCallback<T> {
  return (node) => {
    for (const ref of refs) {
      if (!ref) continue;
      if (typeof ref === "function") ref(node);
      else (ref as { current: T | null }).current = node;
    }
  };
}
