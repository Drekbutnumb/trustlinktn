import * as React from "react";

import { cn, composeRefs } from "@/lib/utils";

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
    if (ref || childRef) merged.ref = composeRefs(ref, childRef);
    return React.cloneElement(child, merged);
  }
  if (React.Children.count(children) > 1) {
    throw new Error("Slot expects a single React element child.");
  }
  return null;
}
