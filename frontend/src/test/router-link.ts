import { createElement, forwardRef, type ComponentType } from "react";

export const ROUTER_LINK_ATTRIBUTE = "data-router-link";

type Props = Record<string, unknown>;

export function markRouterLinks<M extends { default: unknown }>(actual: M): M {
  const exported = actual.default as { default?: unknown };
  const RouterLink = (exported.default ?? exported) as ComponentType<Props>;
  const Marked = forwardRef<HTMLAnchorElement, Props>((props, ref) =>
    createElement(RouterLink, { ...props, ref, [ROUTER_LINK_ATTRIBUTE]: "" }),
  );
  Marked.displayName = "MarkedRouterLink";
  return { ...actual, default: Marked };
}
