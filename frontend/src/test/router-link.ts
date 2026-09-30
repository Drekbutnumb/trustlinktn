/**
 * Test helper: tell a router link from a plain `<a>`.
 *
 * In the DOM both are `<a href>`, and under Vitest the router's link does not even cancel the
 * click (no router is mounted), so a test cannot see which one a component rendered. This wraps
 * Next's link (the one next-intl's `Link` renders) so that every router link carries
 * `data-router-link`. A link to a section of the page it sits on must NOT carry it: only the
 * browser's own fragment navigation moves the keyboard to the section (`inPageHash()` in
 * `@/lib/routes`).
 *
 *   vi.mock("next/link", async (importOriginal) =>
 *     (await import("@/test/router-link")).markRouterLinks(await importOriginal()),
 *   );
 *   ...
 *   expect(link).not.toHaveAttribute(ROUTER_LINK_ATTRIBUTE);
 */
import { createElement, forwardRef, type ComponentType } from "react";

export const ROUTER_LINK_ATTRIBUTE = "data-router-link";

type Props = Record<string, unknown>;

/** The original module with its default export (the link component) marked. */
export function markRouterLinks<M extends { default: unknown }>(actual: M): M {
  // CommonJS interop: the component is `default`, or `default.default`.
  const exported = actual.default as { default?: unknown };
  const RouterLink = (exported.default ?? exported) as ComponentType<Props>;
  const Marked = forwardRef<HTMLAnchorElement, Props>((props, ref) =>
    createElement(RouterLink, { ...props, ref, [ROUTER_LINK_ATTRIBUTE]: "" }),
  );
  Marked.displayName = "MarkedRouterLink";
  return { ...actual, default: Marked };
}
