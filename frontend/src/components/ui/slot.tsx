import * as React from "react";

import { cn, composeRefs } from "@/lib/utils";

/**
 * Minimal `Slot` (the Radix "asChild" pattern, written by hand, no dependency).
 * Renders its single child element and merges the slot's props into it:
 * classNames are merged with `cn`, styles are merged, event handlers are chained
 * (child handler first, then the slot's), refs are composed, anything else the
 * child sets wins.
 */
export interface SlotProps extends React.HTMLAttributes<HTMLElement> {
  children?: React.ReactNode;
  ref?: React.Ref<HTMLElement>;
}

type AnyProps = Record<string, unknown>;

function mergeProps(slotProps: AnyProps, childProps: AnyProps): AnyProps {
  const merged: AnyProps = { ...slotProps };
  for (const key of Object.keys(childProps)) {
    const slotValue = slotProps[key];
    const childValue = childProps[key];
    if (/^on[A-Z]/.test(key)) {
      if (typeof slotValue === "function" && typeof childValue === "function") {
        merged[key] = (...args: unknown[]) => {
          (childValue as (...a: unknown[]) => void)(...args);
          (slotValue as (...a: unknown[]) => void)(...args);
        };
      } else {
        merged[key] = childValue ?? slotValue;
      }
    } else if (key === "style") {
      merged.style = {
        ...(slotValue as React.CSSProperties | undefined),
        ...(childValue as React.CSSProperties | undefined),
      };
    } else if (key === "className") {
      merged.className = cn(slotValue as string, childValue as string);
    } else if (key !== "ref") {
      merged[key] = childValue;
    }
  }
  return merged;
}

export function Slot({ children, ref, ...slotProps }: SlotProps) {
  if (React.isValidElement<AnyProps>(children)) {
    const child = children;
    const childRef = child.props.ref as React.Ref<HTMLElement> | undefined;
    const merged = mergeProps(slotProps as AnyProps, child.props);
    // A ref callback only when there is a ref to forward: a server component may then use
    // `asChild` around a client child (a function cannot cross that boundary).
    if (ref || childRef) merged.ref = composeRefs(ref, childRef);
    return React.cloneElement(child, merged);
  }
  if (React.Children.count(children) > 1) {
    throw new Error("Slot expects a single React element child.");
  }
  return null;
}
